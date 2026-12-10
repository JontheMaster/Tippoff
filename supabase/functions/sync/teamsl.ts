// Reine Logik für den TeamSL-Sync: keine Netzwerk- oder Deno-Abhängigkeiten,
// damit sie mit Vitest getestet werden kann (siehe teamsl.test.ts).

export const TEAMSL_BASE = 'https://www.basketball-bund.net/rest'
export const USER_AGENT = 'Tippoff/1.0 (Vereins-Tippspiel, nur lesend)'

/** Altersklassen, auf die getippt werden darf. */
export const ELIGIBLE_AK = new Set(['U14', 'U16', 'U18', 'U20', 'Senioren'])

// ------------------------------------------------------------------ Rohdaten (Auszug)

export interface RawTeam {
  teamPermanentId: number
  teamname: string
  clubId: number | null
  verzicht?: boolean | null
}

export interface RawLiga {
  ligaId: number
  liganame: string
  akName: string
  geschlecht: string
  skName?: string | null
  skEbeneName?: string | null
  seasonId?: number | null
  seasonName?: string | null
  tableExists?: boolean | null
}

export interface RawMatch {
  matchId: number
  kickoffDate: string // yyyy-MM-dd, Europe/Berlin
  kickoffTime: string // HH:mm, "00:00" = noch nicht angesetzt
  homeTeam: RawTeam
  guestTeam: RawTeam
  ligaData: RawLiga | null
  result: string | null // "74:66"
  ergebnisbestaetigt?: boolean | null
  abgesagt?: boolean | null
  verzicht?: boolean | null
}

export interface RawSpielfeld {
  id: number
  bezeichnung?: string | null
  strasse?: string | null
  plz?: string | null
  ort?: string | null
}

export interface RawTableEntry {
  rang: number
  team: RawTeam
  anzspiele: number
  s: number
  n: number
  koerbe: number
  gegenKoerbe: number
  korbdiff: number
}

// ------------------------------------------------------------------ Zeilen für die Datenbank

export interface LeagueRow {
  liga_id: number
  name: string
  ak: string
  gender: 'm' | 'w' | 'mix'
  class_name: string | null
  level_name: string | null
  is_cup: boolean
  has_table: boolean
  season_id: number | null
  season_name: string | null
}

export interface TeamRow {
  team_permanent_id: number
  club_id: number | null
  name: string
  is_ours: boolean
  short_name: string | null
  main_liga_id: number | null
}

export interface MatchRow {
  match_id: number
  liga_id: number
  kickoff_date: string
  kickoff_at: string
  kickoff_time_set: boolean
  home_team_id: number
  guest_team_id: number
  our_side: 'home' | 'guest' | 'both'
  eligible: boolean
  status: 'scheduled' | 'finished' | 'cancelled'
  cancelled_reason: 'abgesagt' | 'verzicht' | null
  result_home: number | null
  result_guest: number | null
  result_confirmed: boolean
}

export interface Venue {
  id: number
  name: string | null
  street: string | null
  zip: string | null
  city: string | null
}

export interface TableRow {
  liga_id: number
  team_permanent_id: number
  rank: number
  games: number
  wins: number
  losses: number
  points_for: number
  points_against: number
  diff: number
}

// ------------------------------------------------------------------ Hilfsfunktionen

/** TeamSL-Antworthülle prüfen: Fehler kommen oft mit HTTP 200 und status "-1". */
export function unwrap<T>(body: { status?: string; message?: string; data?: T }): T {
  if (body?.status !== '0' || body.data == null) {
    throw new Error(`TeamSL-Fehler: status=${body?.status} ${body?.message ?? ''}`.trim())
  }
  return body.data
}

export function genderOf(geschlecht: string | null | undefined): 'm' | 'w' | 'mix' {
  const g = (geschlecht ?? '').toLowerCase()
  if (g.startsWith('w')) return 'w'
  if (g.startsWith('mix')) return 'mix'
  return 'm'
}

/** Pokal-, Vorbereitungs- und Turnierligen zählen bei der Hauptliga nachrangig. */
export function isCupLiga(l: Pick<RawLiga, 'liganame' | 'skName'>): boolean {
  return /pokal|vorbereitung|turnier|testspiel/i.test(`${l.liganame} ${l.skName ?? ''}`)
}

/** Minuten, die Europe/Berlin zum gegebenen UTC-Zeitpunkt vor UTC liegt (60 oder 120). */
function berlinOffsetMinutes(utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Berlin',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utcMs))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return Math.round((asUtc - utcMs) / 60000)
}

/** Lokales Datum + Uhrzeit (Europe/Berlin) → ISO-Zeitpunkt in UTC. */
export function berlinToIso(date: string, time: string): string {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = (time || '00:00').split(':').map(Number)
  const naive = Date.UTC(y, mo - 1, d, h, mi)
  let utc = naive - berlinOffsetMinutes(naive) * 60000
  utc = naive - berlinOffsetMinutes(utc) * 60000
  return new Date(utc).toISOString()
}

/** "74:66" → [74, 66]; alles andere → null. */
export function parseResult(result: string | null | undefined): [number, number] | null {
  const m = /^\s*(\d+)\s*:\s*(\d+)\s*$/.exec(result ?? '')
  return m ? [Number(m[1]), Number(m[2])] : null
}

/**
 * Nummer und (w)-Zusatz aus dem Teamnamen, relativ zum Vereinsnamen.
 * „Post SV Nürnberg 4 (w)“ → { n: 4, w: true }, „Post SV Nürnberg“ → { n: 1, w: false }
 */
export function teamNumber(teamname: string, clubName: string): { n: number; w: boolean } {
  const rest = teamname.startsWith(clubName) ? teamname.slice(clubName.length) : teamname
  const num = /(?:^|\s)(\d+)(?=\s|$|\()/.exec(rest)
  return { n: num ? Number(num[1]) : 1, w: /\(w\)/i.test(rest) }
}

/**
 * Kurzname nach Vereinsregel: Altersklasse + m/w aus der Liga + Nummer (keine Nummer = 1).
 * Gemischte Ligen zählen als m, ein „(w)“ im Teamnamen wird angehängt.
 * Senioren: „Herren 1“ / „Damen 2“.
 */
export function shortName(teamname: string, clubName: string, ak: string, ligaGender: 'm' | 'w' | 'mix'): string {
  const { n, w } = teamNumber(teamname, clubName)
  if (ak === 'Senioren') return `${ligaGender === 'w' ? 'Damen' : 'Herren'} ${n}`
  return `${ak}${ligaGender === 'w' ? 'w' : 'm'}${n}${w ? ' (w)' : ''}`
}

export function leagueRow(l: RawLiga): LeagueRow {
  return {
    liga_id: l.ligaId,
    name: l.liganame,
    ak: l.akName,
    gender: genderOf(l.geschlecht),
    class_name: l.skName ?? null,
    level_name: l.skEbeneName ?? null,
    is_cup: isCupLiga(l),
    has_table: l.tableExists !== false,
    season_id: l.seasonId ?? null,
    season_name: l.seasonName ?? null,
  }
}

/**
 * Kurzname eines eigenen Teams. Jugend-Bundesligen (WNBL, NBBL, JBBL) heißen wie die Liga,
 * sonst würde z. B. das WNBL-Team genauso heißen wie die U18w1 aus der Bezirksliga.
 */
export function teamShortName(teamname: string, clubName: string, league: Pick<LeagueRow, 'name' | 'ak' | 'gender'>): string {
  const youth = /^(WNBL|NBBL|JBBL)\b/i.exec(league.name)
  if (youth) {
    const { n } = teamNumber(teamname, clubName)
    return youth[1].toUpperCase() + (n > 1 ? ` ${n}` : '')
  }
  return shortName(teamname, clubName, league.ak, league.gender)
}

/** `clubs`: eigene Vereinsnummer(n). */
export function matchRow(m: RawMatch, clubs: number | ReadonlySet<number>): MatchRow {
  const liga = m.ligaData!
  const isOurs = (id: number | null) => (typeof clubs === 'number' ? id === clubs : id != null && clubs.has(id))
  const homeOurs = isOurs(m.homeTeam.clubId)
  const guestOurs = isOurs(m.guestTeam.clubId)
  const res = parseResult(m.result)
  const forfeit = Boolean(m.verzicht || m.homeTeam.verzicht || m.guestTeam.verzicht)
  const cancelled = Boolean(m.abgesagt) || forfeit
  const timeSet = m.kickoffTime !== '00:00'
  return {
    match_id: m.matchId,
    liga_id: liga.ligaId,
    kickoff_date: m.kickoffDate,
    kickoff_at: berlinToIso(m.kickoffDate, m.kickoffTime),
    kickoff_time_set: timeSet,
    home_team_id: m.homeTeam.teamPermanentId,
    guest_team_id: m.guestTeam.teamPermanentId,
    our_side: homeOurs && guestOurs ? 'both' : homeOurs ? 'home' : 'guest',
    eligible: ELIGIBLE_AK.has(liga.akName),
    status: cancelled ? 'cancelled' : res ? 'finished' : 'scheduled',
    cancelled_reason: m.abgesagt ? 'abgesagt' : forfeit ? 'verzicht' : null,
    result_home: res?.[0] ?? null,
    result_guest: res?.[1] ?? null,
    result_confirmed: Boolean(m.ergebnisbestaetigt),
  }
}

/**
 * Wandelt die Vereinsspiele in Datenbankzeilen um.
 * - entdoppelt Spiele (Vereinsduelle stehen doppelt in der Liste)
 * - bestimmt je eigenem Team die Hauptliga (meiste Spiele, Pokal nachrangig) und daraus den Kurznamen
 * `clubs`: eigene Vereinsnummern mit Vereinsnamen, z. B. { 1476: 'Post SV Nürnberg', 5007: 'Post SV Nürnberg' }
 * (das WNBL-Team läuft beim DBB unter einer eigenen Nummer).
 */
export function normalize(raw: RawMatch[], clubs: Record<number, string>) {
  const clubIds = new Set(Object.keys(clubs).map(Number))
  const byId = new Map<number, RawMatch>()
  for (const m of raw) if (m.ligaData && !byId.has(m.matchId)) byId.set(m.matchId, m)
  const matches = [...byId.values()]

  const leagues = new Map<number, LeagueRow>()
  for (const m of matches) leagues.set(m.ligaData!.ligaId, leagueRow(m.ligaData!))

  // Spiele je (eigenes Team, Liga) zählen
  const counts = new Map<number, Map<number, number>>()
  const teams = new Map<number, TeamRow>()
  for (const m of matches) {
    for (const t of [m.homeTeam, m.guestTeam]) {
      const ours = t.clubId != null && clubIds.has(t.clubId)
      if (!teams.has(t.teamPermanentId)) {
        teams.set(t.teamPermanentId, {
          team_permanent_id: t.teamPermanentId,
          club_id: t.clubId ?? null,
          name: t.teamname,
          is_ours: ours,
          short_name: null,
          main_liga_id: null,
        })
      }
      if (ours) {
        const c = counts.get(t.teamPermanentId) ?? new Map<number, number>()
        c.set(m.ligaData!.ligaId, (c.get(m.ligaData!.ligaId) ?? 0) + 1)
        counts.set(t.teamPermanentId, c)
      }
    }
  }

  for (const [teamId, perLiga] of counts) {
    const ranked = [...perLiga.entries()].sort((a, b) => {
      const cupA = leagues.get(a[0])!.is_cup ? 1 : 0
      const cupB = leagues.get(b[0])!.is_cup ? 1 : 0
      return cupA - cupB || b[1] - a[1] || a[0] - b[0]
    })
    const main = leagues.get(ranked[0][0])!
    const team = teams.get(teamId)!
    team.main_liga_id = main.liga_id
    team.short_name = teamShortName(team.name, clubs[team.club_id!] ?? '', main)
  }

  return {
    leagues: [...leagues.values()],
    teams: [...teams.values()],
    matches: matches.map((m) => matchRow(m, clubIds)),
  }
}

export function venueFrom(spielfeld: RawSpielfeld | null | undefined): Venue | null {
  if (!spielfeld?.id) return null
  return {
    id: spielfeld.id,
    name: spielfeld.bezeichnung ?? null,
    street: spielfeld.strasse ?? null,
    zip: spielfeld.plz ?? null,
    city: spielfeld.ort ?? null,
  }
}

export function tableRows(ligaId: number, entries: RawTableEntry[]): TableRow[] {
  return entries.map((e) => ({
    liga_id: ligaId,
    team_permanent_id: e.team.teamPermanentId,
    rank: e.rang,
    games: e.anzspiele,
    wins: e.s,
    losses: e.n,
    points_for: e.koerbe,
    points_against: e.gegenKoerbe,
    diff: e.korbdiff,
  }))
}

/** Ein gespieltes Ligaspiel (beliebige Vereine) für die Formkurve. */
export interface ResultRow {
  match_id: number
  liga_id: number
  kickoff_date: string
  home_team_id: number
  home_name: string
  guest_team_id: number
  guest_name: string
  result_home: number
  result_guest: number
}

/**
 * Gespielte Spiele aus dem Ligaspielplan (`/competition/spielplan/id/{ligaId}`):
 * nur mit Ergebnis und Sieger, ohne Absagen und Verzichte, jedes Spiel einmal.
 */
export function leagueResultRows(ligaId: number, matches: RawMatch[]): ResultRow[] {
  const out = new Map<number, ResultRow>()
  for (const m of matches) {
    if (!m?.homeTeam || !m?.guestTeam || out.has(m.matchId)) continue
    const res = parseResult(m.result)
    const forfeit = Boolean(m.verzicht || m.homeTeam.verzicht || m.guestTeam.verzicht)
    if (!res || res[0] === res[1] || m.abgesagt || forfeit) continue
    out.set(m.matchId, {
      match_id: m.matchId,
      liga_id: ligaId,
      kickoff_date: m.kickoffDate,
      home_team_id: m.homeTeam.teamPermanentId,
      home_name: m.homeTeam.teamname,
      guest_team_id: m.guestTeam.teamPermanentId,
      guest_name: m.guestTeam.teamname,
      result_home: res[0],
      result_guest: res[1],
    })
  }
  return [...out.values()]
}

/** Führt `fn` für alle Elemente aus, höchstens `limit` gleichzeitig. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
