import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export interface Venue {
  id: number
  name: string | null
  street: string | null
  zip: string | null
  city: string | null
}

/** Eine Zeile aus der View `weekend_candidates`: tippbares Spiel (U14 bis Senioren, Fr–So). */
export interface Candidate {
  match_id: number
  weekend_start: string
  kickoff_date: string
  kickoff_at: string
  kickoff_time_set: boolean
  our_side: 'home' | 'guest' | 'both'
  liga_id: number
  league_name: string
  class_name: string | null
  ak: string
  gender: 'm' | 'w' | 'mix'
  home_name: string
  home_short: string | null
  guest_name: string
  guest_short: string | null
  venue: Venue | null
}

export interface Round {
  id: number
  weekend_start: string
  opens_at: string
  target_games: number
  round_no: number
  active_games: number
  first_kickoff: string | null
  last_kickoff: string | null
  phase: 'upcoming' | 'open' | 'done'
}

export interface RoundGame {
  round_game_id: number
  round_id: number
  weekend_start: string
  picked_by: 'auto' | 'admin'
  match_id: number
  kickoff_at: string
  kickoff_time_set: boolean
  kicked_off: boolean
  status: 'scheduled' | 'finished' | 'cancelled'
  our_side: 'home' | 'guest' | 'both'
  result_home: number | null
  result_guest: number | null
  league_name: string
  class_name: string | null
  ak: string
  home_name: string
  home_short: string | null
  guest_name: string
  guest_short: string | null
  venue: Venue | null
  /** Abrechnungsstand: Sieger, 'void' (erstattet) oder null (offen) */
  settled_result: 'home' | 'guest' | 'void' | null
  /** vom Admin annulliert: alle Tipps erstattet, Ergebnisse ändern nichts mehr */
  admin_void: boolean
}

export interface SyncRun {
  finished_at: string | null
  ok: boolean | null
}

type Result<T> = { data: T | null; error: { message: string } | null }
type Load<T> = { data: T | null; error: string | null; loading: boolean; reload: () => void }

function useQuery<T>(run: () => PromiseLike<Result<T>>, key = ''): Load<T> {
  const [tick, setTick] = useState(0)
  const [state, setState] = useState<Omit<Load<T>, 'reload'>>({ data: null, error: null, loading: true })
  useEffect(() => {
    let alive = true
    run().then(({ data, error }) => {
      if (alive) setState({ data, error: error?.message ?? null, loading: false })
    })
    return () => {
      alive = false
    }
    // run wird bei jedem Render neu erzeugt; neu geladen wird über key und reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { ...state, reload }
}

export function useCandidates(weekendStart?: string) {
  return useQuery<Candidate[]>(() => {
    let q = supabase.from('weekend_candidates').select('*').order('kickoff_at', { ascending: true })
    if (weekendStart) q = q.eq('weekend_start', weekendStart)
    return q.returns<Candidate[]>()
  }, weekendStart ?? 'all')
}

export function useLastSync() {
  return useQuery<SyncRun[]>(() =>
    supabase
      .from('sync_runs')
      .select('finished_at, ok')
      .eq('ok', true)
      .order('finished_at', { ascending: false })
      .limit(1)
      .returns<SyncRun[]>(),
  )
}

/** Laufende und kommende Runden mit ihren Spielen. */
export function useRounds() {
  return useQuery<{ rounds: Round[]; games: RoundGame[] }>(async () => {
    const r = await supabase
      .from('rounds_view')
      .select('*')
      .neq('phase', 'done')
      .order('weekend_start', { ascending: true })
      .limit(4)
      .returns<Round[]>()
    if (r.error) return { data: null, error: r.error }
    const ids = (r.data ?? []).map((x) => x.id)
    const g = await supabase
      .from('round_games_view')
      .select('*')
      .in('round_id', ids.length ? ids : [-1])
      .order('kickoff_at', { ascending: true })
      .returns<RoundGame[]>()
    if (g.error) return { data: null, error: g.error }
    return { data: { rounds: r.data ?? [], games: g.data ?? [] }, error: null }
  })
}

// ------------------------------------------------------------------ Etappe 3: Tipps, Töpfe, Einstellungen

export interface Settings {
  house_seed: number
  min_stake: number
  start_coins: number
  weekly_coins: number
  games_per_round: number
  reminder_hour: number
  floor_coins: number
  vapid_public_key: string | null
  /** Absender für E-Mail-Erinnerungen; leer = kein E-Mail-Versand */
  mail_from: string | null
}

export function useSettings(key = 0) {
  return useQuery<Settings>(
    () =>
      supabase
        .from('settings')
        .select('house_seed, min_stake, start_coins, weekly_coins, games_per_round, reminder_hour, floor_coins, vapid_public_key, mail_from')
        .single<Settings>(),
    String(key),
  )
}

// ------------------------------------------------------------------ Formkurve

/** Ein Ligaspiel aus Sicht eines Teams (neueste zuerst). */
export interface FormGame {
  date: string // yyyy-MM-dd
  opponent: string
  home: boolean
  for: number
  against: number
}

export interface TeamForm {
  rank: number | null
  wins: number | null
  losses: number | null
  last: FormGame[]
}

export interface HeadToHead {
  date: string
  home_id: number
  home: string
  guest: string
  result_home: number
  result_guest: number
}

export interface LeagueTableRow {
  rank: number
  team_id: number
  name: string
  wins: number
  losses: number
}

export interface MatchForm {
  home_id: number
  guest_id: number
  home: TeamForm
  guest: TeamForm
  h2h: HeadToHead[]
  /** komplette Ligatabelle (leer, wenn die Liga keine hat) */
  table: LeagueTableRow[]
}

/** Letzte 5 Ligaspiele beider Teams, Tabellenplatz und direkter Vergleich, je Spiel. */
export function useMatchForms(matchIds: number[]) {
  const key = matchIds.join(',')
  return useQuery<Record<string, MatchForm>>(async () => {
    if (!matchIds.length) return { data: {}, error: null }
    const res = await supabase.rpc('match_forms', { p_match_ids: matchIds })
    return { data: (res.data ?? {}) as Record<string, MatchForm>, error: res.error }
  }, key)
}

export interface Pool {
  round_game_id: number
  stake_home: number
  stake_guest: number
  tips: number
}

export interface BetRow {
  round_game_id: number
  side: 'home' | 'guest'
  stake: number
}

export interface PublicBetRow extends BetRow {
  nickname: string
  is_me: boolean
}

/** Töpfe einer Runde, eigene Tipps und (für begonnene Spiele) die Tipps aller. */
export function useRoundDetails(roundId: number | undefined, userId: string | undefined, lockedIds: number[], key: number) {
  return useQuery<{ pools: Pool[]; mine: BetRow[]; everyone: PublicBetRow[] }>(async () => {
    if (!roundId) return { data: { pools: [], mine: [], everyone: [] }, error: null }
    const pools = await supabase.rpc('round_pools', { p_round_id: roundId })
    if (pools.error) return { data: null, error: pools.error }
    const poolRows = (pools.data ?? []) as Pool[]
    let mine: BetRow[] = []
    let everyone: PublicBetRow[] = []
    if (userId) {
      const ids = poolRows.map((p) => p.round_game_id)
      const m = await supabase
        .from('bets')
        .select('round_game_id, side, stake')
        .eq('user_id', userId)
        .eq('status', 'open')
        .in('round_game_id', ids.length ? ids : [-1])
        .returns<BetRow[]>()
      if (m.error) return { data: null, error: m.error }
      mine = m.data ?? []
      if (lockedIds.length) {
        const e = await supabase
          .from('public_bets_view')
          .select('round_game_id, nickname, side, stake, is_me')
          .in('round_game_id', lockedIds)
          .neq('status', 'refunded')
          .returns<PublicBetRow[]>()
        if (e.error) return { data: null, error: e.error }
        everyone = e.data ?? []
      }
    }
    return { data: { pools: poolRows, mine, everyone }, error: null }
  }, `${roundId}-${userId}-${lockedIds.join(',')}-${key}`)
}

export interface MyBet {
  id: number
  round_game_id: number
  side: 'home' | 'guest'
  stake: number
  status: 'open' | 'won' | 'lost' | 'refunded'
  payout: number | null
  refund_reason: string | null
  weekend_start: string
  kickoff_at: string
  match_status: 'scheduled' | 'finished' | 'cancelled'
  result_home: number | null
  result_guest: number | null
  our_side: 'home' | 'guest' | 'both'
  class_name: string | null
  league_name: string
  home_name: string
  home_short: string | null
  guest_name: string
  guest_short: string | null
}

export interface LedgerRow {
  id: number
  amount: number
  reason: 'start' | 'weekly' | 'floor' | 'bet' | 'payout' | 'refund' | 'correction'
  note: string | null
  created_at: string
}

export function useMyBets(userId: string | undefined) {
  return useQuery<{ bets: MyBet[]; ledger: LedgerRow[] }>(async () => {
    if (!userId) return { data: { bets: [], ledger: [] }, error: null }
    const b = await supabase.from('my_bets_view').select('*').order('kickoff_at', { ascending: false }).limit(60).returns<MyBet[]>()
    if (b.error) return { data: null, error: b.error }
    const l = await supabase
      .from('ledger')
      .select('id, amount, reason, note, created_at')
      .order('created_at', { ascending: false })
      .limit(40)
      .returns<LedgerRow[]>()
    if (l.error) return { data: null, error: l.error }
    return { data: { bets: b.data ?? [], ledger: l.data ?? [] }, error: null }
  }, userId ?? 'anon')
}

export interface LeaderRow {
  nickname: string
  coins: number
  week: number
  is_me: boolean
}

export function useLeaderboard(userId: string | undefined) {
  return useQuery<LeaderRow[]>(async () => {
    if (!userId) return { data: [], error: null }
    const res = await supabase.rpc('leaderboard')
    return { data: (res.data ?? []) as LeaderRow[], error: res.error }
  }, userId ?? 'anon')
}

export interface InviteCode {
  code: string
  uses_left: number
  note: string | null
  created_at: string
}

export function useInvites(enabled: boolean, key: number) {
  return useQuery<InviteCode[]>(async () => {
    if (!enabled) return { data: [], error: null }
    return supabase.from('invite_codes').select('code, uses_left, note, created_at').order('created_at', { ascending: false }).returns<InviteCode[]>()
  }, `${enabled}-${key}`)
}

export interface MissingResult {
  round_game_id: number
  match_id: number
  kickoff_at: string
  our_side: 'home' | 'guest' | 'both'
  home_name: string
  home_short: string | null
  guest_name: string
  guest_short: string | null
  class_name: string | null
  league_name: string
  open_bets: number
}

/** Angepfiffene Rundenspiele ohne Ergebnis (für den Admin). */
export function useMissingResults(enabled: boolean, key: number) {
  return useQuery<MissingResult[]>(async () => {
    if (!enabled) return { data: [], error: null }
    return supabase.from('results_missing_view').select('*').order('kickoff_at', { ascending: false }).returns<MissingResult[]>()
  }, `${enabled}-${key}`)
}
