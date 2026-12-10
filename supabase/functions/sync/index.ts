// Edge Function „sync“: holt Vereinsspiele, Hallen, Tabellen und Ligaergebnisse (für die Formkurve) aus TeamSL, schreibt sie in die Datenbank,
// hält die Wochenrunden aktuell (build-rounds.ts) und rechnet fertige Spiele ab (settle_due).
// Aufruf per pg_cron (Header x-sync-secret, geprüft über public.sync_secret_ok).
// Nur lesend gegenüber TeamSL; keine Personendaten (Schiris, Spieler) werden gespeichert.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { buildRounds } from './build-rounds.ts'
import {
  leagueResultRows,
  normalize,
  pool,
  tableRows,
  TEAMSL_BASE,
  unwrap,
  USER_AGENT,
  venueFrom,
  type RawMatch,
  type RawSpielfeld,
  type RawTableEntry,
} from './teamsl.ts'

const CLUB_ID = 1476
// Das WNBL-Team läuft beim DBB unter einer eigenen Vereinsnummer; Ausfälle hier brechen den Sync nicht ab.
const EXTRA_CLUB_IDS = [5007]
const RANGE_DAYS = 35 // Tage in die Zukunft (dazu liefert TeamSL ca. 4 Wochen zurück)
const VENUE_DAYS = 22 // Hallen nur für Spiele der nächsten ~3 Wochenenden
const VENUE_MAX_AGE_H = 24
const TABLE_MAX_AGE_H = 20
const PARALLEL = 6

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function teamsl<T>(path: string): Promise<T> {
  const res = await fetch(`${TEAMSL_BASE}${path}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
  if (!res.ok) throw new Error(`TeamSL ${path}: HTTP ${res.status}`)
  return unwrap<T>(await res.json())
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()

Deno.serve(async (req) => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const secret = req.headers.get('x-sync-secret') ?? ''
  const { data: allowed } = await db.rpc('sync_secret_ok', { secret })
  if (allowed !== true) return json({ error: 'unauthorized' }, 401)

  const { data: run } = await db.from('sync_runs').insert({}).select('id').single()
  const finish = (fields: Record<string, unknown>) =>
    db.from('sync_runs').update({ finished_at: new Date().toISOString(), ...fields }).eq('id', run!.id)

  try {
    // 1) Vereinsspiele (Post SV und das WNBL-Team unter seiner DBB-Vereinsnummer)
    type ClubMatches = { club: { vereinsname: string }; matches: RawMatch[] }
    const clubPath = (id: number) => `/club/id/${id}/actualmatches?justHome=false&rangeDays=${RANGE_DAYS}`
    const club = await teamsl<ClubMatches>(clubPath(CLUB_ID))
    const clubNames: Record<number, string> = { [CLUB_ID]: club.club.vereinsname }
    let rawMatches = club.matches
    for (const id of EXTRA_CLUB_IDS) {
      try {
        const extra = await teamsl<ClubMatches>(clubPath(id))
        clubNames[id] = extra.club.vereinsname
        rawMatches = rawMatches.concat(extra.matches ?? [])
      } catch (e) {
        console.warn(`Spiele von Verein ${id} nicht geladen:`, e)
      }
    }
    const { leagues, teams, matches } = normalize(rawMatches, clubNames)
    const now = new Date().toISOString()

    // Verlegungen erkennen: bisherige Anstoßzeiten laden
    const ids = matches.map((m) => m.match_id)
    const { data: existing, error: exErr } = await db.from('matches').select('match_id, kickoff_at').in('match_id', ids)
    if (exErr) throw exErr
    const before = new Map((existing ?? []).map((m) => [m.match_id as number, m.kickoff_at as string]))
    const moved = matches
      .filter((m) => before.has(m.match_id) && new Date(before.get(m.match_id)!).getTime() !== new Date(m.kickoff_at).getTime())
      .map((m) => ({ match_id: m.match_id, old_kickoff_at: before.get(m.match_id), new_kickoff_at: m.kickoff_at }))

    let r = await db.from('leagues').upsert(leagues.map((l) => ({ ...l, updated_at: now })), { onConflict: 'liga_id' })
    if (r.error) throw r.error
    r = await db.from('teams').upsert(teams.map((t) => ({ ...t, updated_at: now })), { onConflict: 'team_permanent_id' })
    if (r.error) throw r.error
    // Vom Admin eingetragene Ergebnisse nicht mit „noch offen“ überschreiben; ein offizielles Ergebnis gewinnt
    const { data: manual, error: mErr } = await db.from('matches').select('match_id').eq('result_manual', true).in('match_id', ids)
    if (mErr) throw mErr
    const manualIds = new Set((manual ?? []).map((m) => m.match_id as number))
    const keepManual = matches.filter((m) => manualIds.has(m.match_id) && m.status === 'scheduled')
    const regular = matches
      .filter((m) => !keepManual.includes(m))
      .map((m) => ({ ...m, result_manual: false, synced_at: now }))
    r = await db.from('matches').upsert(regular, { onConflict: 'match_id' })
    if (r.error) throw r.error
    if (keepManual.length) {
      const rows = keepManual.map(({ status: _s, result_home: _h, result_guest: _g, result_confirmed: _c, cancelled_reason: _r, ...rest }) => ({
        ...rest,
        synced_at: now,
      }))
      r = await db.from('matches').upsert(rows, { onConflict: 'match_id' })
      if (r.error) throw r.error
    }
    if (moved.length) {
      r = await db.from('match_history').insert(moved)
      if (r.error) throw r.error
    }

    // 2) Hallen für anstehende, tippbare Spiele (nur Spielfeld, keine Namen)
    const today = now.slice(0, 10)
    const until = new Date(Date.now() + VENUE_DAYS * 86400_000).toISOString().slice(0, 10)
    const { data: needVenue, error: vErr } = await db
      .from('matches')
      .select('match_id, venue')
      .eq('eligible', true)
      .eq('status', 'scheduled')
      .gte('kickoff_date', today)
      .lte('kickoff_date', until)
      .or(`venue_synced_at.is.null,venue_synced_at.lt.${hoursAgo(VENUE_MAX_AGE_H)}`)
    if (vErr) throw vErr

    let venues = 0
    await pool(needVenue ?? [], PARALLEL, async (m) => {
      try {
        const info = await teamsl<{ matchInfo?: { spielfeld?: RawSpielfeld } }>(`/match/id/${m.match_id}/matchInfo`)
        const venue = venueFrom(info.matchInfo?.spielfeld)
        const oldId = (m.venue as { id?: number } | null)?.id ?? null
        await db.from('matches').update({ venue, venue_synced_at: new Date().toISOString() }).eq('match_id', m.match_id)
        if (oldId && venue && oldId !== venue.id) {
          await db.from('match_history').insert({ match_id: m.match_id, old_venue_id: oldId, new_venue_id: venue.id })
        }
        venues++
      } catch (e) {
        console.warn(`Halle für Spiel ${m.match_id} nicht geladen:`, e)
      }
    })

    // 3) Tabellen der Ligen mit anstehenden, tippbaren Spielen (höchstens einmal pro TABLE_MAX_AGE_H)
    const { data: upcoming, error: uErr } = await db
      .from('matches')
      .select('liga_id, leagues!inner(has_table)')
      .eq('eligible', true)
      .eq('status', 'scheduled')
      .gte('kickoff_date', today)
      .lte('kickoff_date', until)
      .eq('leagues.has_table', true)
    if (uErr) throw uErr
    const ligaIds = [...new Set((upcoming ?? []).map((m) => m.liga_id as number))]
    const { data: fresh } = await db
      .from('league_tables')
      .select('liga_id')
      .in('liga_id', ligaIds.length ? ligaIds : [-1])
      .gte('synced_at', hoursAgo(TABLE_MAX_AGE_H))
    const freshIds = new Set((fresh ?? []).map((t) => t.liga_id as number))

    let tables = 0
    await pool(ligaIds.filter((id) => !freshIds.has(id)), PARALLEL, async (ligaId) => {
      try {
        const data = await teamsl<{ tabelle?: { entries?: RawTableEntry[] } }>(`/competition/table/id/${ligaId}`)
        const rows = tableRows(ligaId, data.tabelle?.entries ?? []).map((t) => ({ ...t, synced_at: new Date().toISOString() }))
        if (rows.length) {
          const res = await db.from('league_tables').upsert(rows, { onConflict: 'liga_id,team_permanent_id' })
          if (res.error) throw res.error
          tables++
        }
      } catch (e) {
        console.warn(`Tabelle für Liga ${ligaId} nicht geladen:`, e)
      }
    })

    // 3b) Ergebnisse aller Spiele dieser Ligen für die Formkurve (Ligaspielplan, höchstens einmal pro TABLE_MAX_AGE_H).
    //     Nur Zusatzinfo: Fehler hier brechen den Sync nicht ab.
    const { data: staleLeagues, error: sErr } = await db
      .from('leagues')
      .select('liga_id')
      .in('liga_id', ligaIds.length ? ligaIds : [-1])
      .or(`results_synced_at.is.null,results_synced_at.lt.${hoursAgo(TABLE_MAX_AGE_H)}`)
    if (sErr) console.warn('Ligen für die Formkurve nicht geladen:', sErr.message)

    let results = 0
    await pool((staleLeagues ?? []).map((l) => l.liga_id as number), PARALLEL, async (ligaId) => {
      try {
        const plan = await teamsl<{ matches?: RawMatch[] }>(`/competition/spielplan/id/${ligaId}`)
        const stamp = new Date().toISOString()
        const rows = leagueResultRows(ligaId, plan.matches ?? []).map((row) => ({ ...row, synced_at: stamp }))
        if (rows.length) {
          const res = await db.from('league_results').upsert(rows, { onConflict: 'match_id' })
          if (res.error) throw res.error
        }
        const upd = await db.from('leagues').update({ results_synced_at: stamp }).eq('liga_id', ligaId)
        if (upd.error) throw upd.error
        results++
      } catch (e) {
        console.warn(`Spielplan für Liga ${ligaId} nicht geladen:`, e)
      }
    })

    // 4) Wochenrunden anlegen, bereinigen und auffüllen
    const rounds = await buildRounds(db)

    // 5) Fertige oder abgesagte Rundenspiele abrechnen (Gewinne, Erstattungen, Korrekturen)
    const settled = await db.rpc('settle_due')
    if (settled.error) throw settled.error

    await finish({ ok: true, matches: matches.length, venues, tables })
    return json({ ok: true, matches: matches.length, moved: moved.length, venues, tables, results, rounds, settled: settled.data })
  } catch (e) {
    // Supabase-Fehler sind keine Error-Instanzen, haben aber ein message-Feld
    const message = e instanceof Error ? e.message : ((e as { message?: string })?.message ?? JSON.stringify(e))
    console.error('Sync fehlgeschlagen:', message)
    await finish({ ok: false, error: message.slice(0, 500) })
    return json({ ok: false, error: message }, 500)
  }
})
