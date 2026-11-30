import type { Session } from '@supabase/supabase-js'
import { useEffect, useState, type ReactNode } from 'react'
import { AuthContext, type AuthState } from './auth-context'
import { supabase } from './supabase'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ session: null, isAdmin: false, loading: true })

  useEffect(() => {
    let alive = true
    const apply = async (session: Session | null) => {
      let isAdmin = false
      if (session) {
        const { data } = await supabase.rpc('is_admin')
        isAdmin = data === true
      }
      if (alive) setState({ session, isAdmin, loading: false })
    }
    supabase.auth.getSession().then(({ data }) => apply(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      // Nicht direkt im Callback awaiten (Supabase-Empfehlung), sondern entkoppelt laden.
      setTimeout(() => apply(session), 0)
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}
