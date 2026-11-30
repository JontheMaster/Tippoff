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
