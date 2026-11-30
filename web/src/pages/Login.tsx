import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { authErrorText, useAuth } from '../lib/auth-context'
import { supabase } from '../lib/supabase'

export function Login() {
  const { session } = useAuth()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  if (session) return <Navigate to="/profil" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!email.includes('@')) return setError('Bitte gib eine gültige E-Mail-Adresse ein.')
    if (password.length < 8) return setError('Das Passwort braucht mindestens 8 Zeichen.')
    setBusy(true)
    const res =
      mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/profil` } })
    setBusy(false)
    if (res.error) return setError(authErrorText(res.error.message))
    if (mode === 'signup' && !res.data.session) setSent(true)
  }

  return (
    <>
      <div className="page-title">
        <Link to="/profil" className="back-link">
          <Icon name="arrow" style={{ transform: 'rotate(-135deg)' }} /> Profil
        </Link>
        <h1>{mode === 'signin' ? 'Anmelden' : 'Konto erstellen'}</h1>
        <p>Google, Apple und Einladungscodes kommen mit dem Tippen. Bis dahin geht es mit E-Mail und Passwort.</p>
      </div>

      {sent ? (
        <div className="glass note" style={{ marginTop: 20 }}>
          <Icon name="check" />
          <span>Fast geschafft: Wir haben dir eine Mail geschickt. Bestätige den Link darin und melde dich dann hier an.</span>
        </div>
      ) : (
        <form className="glass form" onSubmit={submit} noValidate>
          <label className="field">
            <span>E-Mail</span>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span>Passwort</span>
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
            />
          </label>
          {error && (
            <p className="form__error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn--ink btn--block" disabled={busy}>
            {busy ? 'Einen Moment …' : mode === 'signin' ? 'Anmelden' : 'Konto erstellen'}
          </button>
          <button
            type="button"
            className="form__switch"
            onClick={() => {
              setMode(mode === 'signin' ? 'signup' : 'signin')
              setError(null)
            }}
          >
            {mode === 'signin' ? 'Noch kein Konto? Jetzt erstellen' : 'Schon ein Konto? Anmelden'}
          </button>
        </form>
      )}
    </>
  )
}
