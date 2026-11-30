import type { Session } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

export interface AuthState {
  session: Session | null
  isAdmin: boolean
  loading: boolean
}

export const AuthContext = createContext<AuthState>({ session: null, isAdmin: false, loading: true })

export const useAuth = () => useContext(AuthContext)

/** Fehlermeldungen von Supabase Auth auf Deutsch. */
export function authErrorText(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-Mail oder Passwort stimmt nicht.'
  if (/email not confirmed/i.test(message)) return 'Bitte bestätige zuerst deine E-Mail-Adresse (Link in der Mail).'
  if (/already registered|already exists/i.test(message)) return 'Für diese E-Mail gibt es schon ein Konto. Melde dich an.'
  if (/password should be at least/i.test(message)) return 'Das Passwort ist zu kurz (mindestens 8 Zeichen).'
  if (/rate limit|too many/i.test(message)) return 'Zu viele Versuche. Bitte warte kurz.'
  return message
}
