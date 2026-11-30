import { useEffect, useState } from 'react'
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

export interface SyncRun {
  finished_at: string | null
  ok: boolean | null
}

type Load<T> = { data: T | null; error: string | null; loading: boolean }

function useQuery<T>(run: () => PromiseLike<{ data: T | null; error: { message: string } | null }>): Load<T> {
  const [state, setState] = useState<Load<T>>({ data: null, error: null, loading: true })
  useEffect(() => {
    let alive = true
    run().then(({ data, error }) => {
      if (alive) setState({ data, error: error?.message ?? null, loading: false })
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return state
}

export function useCandidates() {
  return useQuery<Candidate[]>(() =>
    supabase.from('weekend_candidates').select('*').order('kickoff_at', { ascending: true }).returns<Candidate[]>(),
  )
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

/** Gruppiert nach Wochenende (Freitag als Schlüssel), Reihenfolge bleibt erhalten. */
export function byWeekend(rows: Candidate[]) {
  const groups = new Map<string, Candidate[]>()
  for (const r of rows) groups.set(r.weekend_start, [...(groups.get(r.weekend_start) ?? []), r])
  return [...groups.entries()].map(([start, games]) => ({ start, games }))
}
