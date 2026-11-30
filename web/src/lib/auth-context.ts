import type { Session } from '@supabase/supabase-js'
import { createContext, useContext } from 'react'

export interface Profile {
  id: string
  nickname: string
  remind_thursday: boolean
  notify_results: boolean
  notify_deadline: boolean
  email_fallback: boolean
}

export interface AuthState {
  session: Session | null
  profile: Profile | null
  isAdmin: boolean
  balance: number | null
  loading: boolean
  /** Profil, Admin-Status und Guthaben neu laden (z. B. nach einem Tipp). */
  refresh: () => Promise<void>
}

export const AuthContext = createContext<AuthState>({
  session: null,
  profile: null,
  isAdmin: false,
  balance: null,
  loading: true,
  refresh: async () => {},
})

export const useAuth = () => useContext(AuthContext)

/** Fehlermeldungen von Supabase Auth auf Deutsch. */
export function authErrorText(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-Mail oder Passwort stimmt nicht.'
  if (/email not confirmed/i.test(message)) return 'Bitte bestätige zuerst deine E-Mail-Adresse (Link in der Mail).'
  if (/already registered|already exists/i.test(message)) return 'Für diese E-Mail gibt es schon ein Konto. Melde dich an.'
  if (/password should be at least/i.test(message)) return 'Das Passwort ist zu kurz (mindestens 8 Zeichen).'
  if (/rate limit|too many/i.test(message)) return 'Zu viele Versuche. Bitte warte kurz.'
  if (/provider is not enabled|unsupported provider/i.test(message)) return 'Die Google-Anmeldung ist noch nicht eingerichtet.'
  return message
}
