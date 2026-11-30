import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAuth } from '../lib/auth-context'
import { useSettings } from '../lib/data'
import { coins } from '../lib/format'
import { supabase } from '../lib/supabase'

/** Onboarding nach der ersten Anmeldung: Einladungscode einlösen und Spitzname wählen. */
export function Welcome() {
  const { session, profile, isAdmin, loading, refresh } = useAuth()
  const settings = useSettings()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [nickname, setNickname] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading) return <p className="muted-line">Einen Moment …</p>
  if (!session) return <Navigate to="/login" replace />
  if (profile) return <Navigate to="/" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const nick = nickname.trim()
    if (nick.length < 2 || nick.length > 20) return setError('Der Spitzname braucht 2 bis 20 Zeichen.')
    if (!isAdmin && !code.trim()) return setError('Bitte gib deinen Einladungscode ein.')
    setBusy(true)
    const { error: err } = await supabase.rpc('redeem_invite', { p_code: code, p_nickname: nick })
    setBusy(false)
    if (err) return setError(err.message)
    await refresh()
    navigate('/', { replace: true })
  }

  return (
    <>
      <div className="page-title">
        <h1>Willkommen!</h1>
        <p>
          Noch ein Schritt: {isAdmin ? 'Wähle deinen Spitznamen.' : 'Löse deinen Einladungscode ein und wähle einen Spitznamen.'} Zum Start
          bekommst du {coins(settings.data?.start_coins ?? 1000)} Coins.
        </p>
      </div>

      <form className="glass form" onSubmit={submit} noValidate>
        {!isAdmin && (
          <label className="field">
            <span>Einladungscode</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="TIP-…"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}
        <label className="field">
          <span>Spitzname (für die Rangliste)</span>
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} autoComplete="nickname" />
        </label>
        {error && (
          <p className="form__error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn--ink btn--block" disabled={busy}>
          {busy ? 'Einen Moment …' : 'Los geht’s'}
          <Icon name="arrow" />
        </button>
        <button type="button" className="form__switch" onClick={() => supabase.auth.signOut()}>
          Mit einem anderen Konto anmelden
        </button>
      </form>
    </>
  )
}
