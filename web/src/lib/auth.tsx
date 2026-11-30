import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AuthContext, type AuthState, type Profile } from './auth-context'
import { supabase } from './supabase'

type Loaded = Omit<AuthState, 'refresh'>

async function loadFor(session: Session | null): Promise<Loaded> {
  if (!session) return { session: null, profile: null, isAdmin: false, balance: null, loading: false }
  const [admin, prof, bal] = await Promise.all([
    supabase.rpc('is_admin'),
    supabase
      .from('profiles')
      .select('id, nickname, remind_thursday, notify_results, notify_deadline, email_fallback')
      .eq('id', session.user.id)
      .maybeSingle<Profile>(),
    supabase.rpc('my_balance'),
  ])
  return {
    session,
    profile: prof.data ?? null,
    isAdmin: admin.data === true,
    balance: typeof bal.data === 'number' ? bal.data : null,
    loading: false,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Loaded>({ session: null, profile: null, isAdmin: false, balance: null, loading: true })
  const sessionRef = useRef<Session | null>(null)

  const apply = useCallback(async (session: Session | null) => {
    sessionRef.current = session
    const next = await loadFor(session)
    if (sessionRef.current === session) setState(next)
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => apply(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      // Nicht direkt im Callback awaiten (Supabase-Empfehlung), sondern entkoppelt laden.
      setTimeout(() => apply(session), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [apply])

  const refresh = useCallback(() => apply(sessionRef.current), [apply])

  return <AuthContext.Provider value={{ ...state, refresh }}>{children}</AuthContext.Provider>
}
