// Legt Runden für die nächsten Wochenenden an und hält sie aktuell:
// - neue Wochenenden bekommen eine Runde mit Auto-Vorschlag
// - abgesagte oder aus dem Wochenende verlegte Spiele fliegen raus (Einsätze werden erstattet)
// - fehlende Plätze werden bis zur Zielzahl der Runde aufgefüllt
// Vom Admin entfernte Spiele werden nicht wieder vorgeschlagen.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import { mondayBefore, ourTeams, pickGames, type Candidate } from './rounds.ts'
import { berlinToIso } from './teamsl.ts'

interface RoundGameRow {
  id: number
  match_id: number
  removed_at: string | null
  matches: { kickoff_at: string; status: string; our_side: Candidate['our_side']; home_team_id: number; guest_team_id: number }
}

interface RoundRow {
  id: number
  weekend_start: string
  target_games: number
  round_games: RoundGameRow[]
}

const RECENT_ROUNDS = 2

export async function buildRounds(db: SupabaseClient) {
  const stats = { created: 0, added: 0, removed: 0 }
  const now = Date.now()

  const { data: settings, error: sErr } = await db.from('settings').select('games_per_round, rounds_ahead').single()
  if (sErr) throw sErr

  const { data: cands, error: cErr } = await db
    .from('weekend_candidates')
    .select('match_id, weekend_start, kickoff_at, kickoff_time_set, our_side, liga_id, ak, home_team_id, guest_team_id')
    .order('kickoff_at')
    .returns<Candidate[]>()
  if (cErr) throw cErr
  const weekends = [...new Set((cands ?? []).map((c) => c.weekend_start))].sort().slice(0, settings.rounds_ahead)
  if (!weekends.length) return stats

  // Tabellenplätze für die Spannungs-Bewertung
  const ligaIds = [...new Set(cands!.map((c) => c.liga_id))]
  const { data: tbl, error: tErr } = await db.from('league_tables').select('liga_id, team_permanent_id, rank').in('liga_id', ligaIds)
  if (tErr) throw tErr
  const ranks = new Map<number, Map<number, number>>()
  for (const t of tbl ?? []) {
    const m = ranks.get(t.liga_id) ?? new Map<number, number>()
    m.set(t.team_permanent_id, t.rank)
    ranks.set(t.liga_id, m)
  }

  // Bestehende Runden ab drei Wochen vor dem ersten Wochenende (für „zuletzt dran“)
  const since = new Date(Date.parse(`${weekends[0]}T12:00:00Z`) - 21 * 86400_000).toISOString().slice(0, 10)
  const { data: existing, error: rErr } = await db
    .from('rounds')
    .select('id, weekend_start, target_games, round_games(id, match_id, removed_at, matches(kickoff_at, status, our_side, home_team_id, guest_team_id))')
    .gte('weekend_start', since)
    .order('weekend_start')
    .returns<RoundRow[]>()
  if (rErr) throw rErr
  const rounds = existing ?? []

  for (const weekend of weekends) {
    let round = rounds.find((r) => r.weekend_start === weekend)
    if (!round) {
      const { data: created, error } = await db
        .from('rounds')
        .insert({
          weekend_start: weekend,
          opens_at: berlinToIso(mondayBefore(weekend), '00:00'),
          target_games: settings.games_per_round,
        })
        .select('id, weekend_start, target_games')
        .single()
      if (error) throw error
      round = { ...created, round_games: [] } as RoundRow
      rounds.push(round)
      rounds.sort((a, b) => a.weekend_start.localeCompare(b.weekend_start))
      stats.created++
    }

    const candsW = cands!.filter((c) => c.weekend_start === weekend)
    const candIds = new Set(candsW.map((c) => c.match_id))

    // Abgesagte oder verlegte Spiele (noch nicht begonnen) entfernen
    for (const g of round.round_games.filter((x) => !x.removed_at)) {
      const cancelled = g.matches.status === 'cancelled'
      const moved = Date.parse(g.matches.kickoff_at) > now && !candIds.has(g.match_id)
      if (!cancelled && !moved) continue
      const reason = cancelled ? 'auto: abgesagt' : 'auto: verlegt'
      const refund = await db.rpc('refund_round_game', { p_round_game_id: g.id, p_reason: reason })
      if (refund.error) throw refund.error
      const { error } = await db.from('round_games').update({ removed_at: new Date().toISOString(), removed_reason: reason }).eq('id', g.id)
      if (error) throw error
      g.removed_at = new Date().toISOString()
      stats.removed++
    }

    // Auffüllen
    const active = round.round_games.filter((x) => !x.removed_at)
    const missing = round.target_games - active.length
    if (missing <= 0) continue

    const before = rounds.filter((r) => r.weekend_start < weekend).slice(-RECENT_ROUNDS)
    const recentTeams = new Set<number>()
    for (const r of before) {
      for (const g of r.round_games.filter((x) => !x.removed_at)) {
        ourTeams({ ...g.matches } as Candidate).forEach((t) => recentTeams.add(t))
      }
    }

    const excluded = new Set<number>(round.round_games.map((g) => g.match_id)) // auch vom Admin entfernte
    for (const r of rounds) for (const g of r.round_games) if (!g.removed_at) excluded.add(g.match_id)
    const already = active.map((g) => candsW.find((c) => c.match_id === g.match_id)).filter((c): c is Candidate => !!c)

    const picks = pickGames(candsW, missing, { recentTeams, ranks, excluded, already, now, random: Math.random })
    if (!picks.length) continue
    const { data: inserted, error } = await db
      .from('round_games')
      .insert(picks.map((p) => ({ round_id: round!.id, match_id: p.match_id, picked_by: 'auto' })))
      .select('id, match_id, removed_at')
    if (error) throw error
    for (const ins of inserted ?? []) {
      const p = picks.find((x) => x.match_id === ins.match_id)!
      round.round_games.push({
        ...ins,
        matches: { kickoff_at: p.kickoff_at, status: 'scheduled', our_side: p.our_side, home_team_id: p.home_team_id, guest_team_id: p.guest_team_id },
      })
    }
    stats.added += picks.length
  }

  return stats
}
