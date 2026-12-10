import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth-context'
import { useSettings } from '../lib/data'
import { enablePush, pushState, type PushState } from '../lib/push'
import { Icon } from './Icon'

// „Später“ blendet den Hinweis für ein paar Tage aus, danach kommt er wieder, bis Mitteilungen an sind.
const SNOOZE_KEY = 'tippoff.push-prompt-until'
const SNOOZE_DAYS = 3

function snoozed(): boolean {
  try {
    return Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now()
  } catch {
    return false
  }
}

function snooze() {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86400_000))
  } catch {
    // privater Modus o. Ä.: dann nur für diese Sitzung
  }
}

/**
 * Hinweis auf der Startseite: Mitteilungen aktivieren, damit man keinen Tipp verpasst.
 * Erscheint nur, wenn das Gerät Push kann, aber noch kein Abo hat. Im iPhone-Browser
 * (noch nicht installiert) übernimmt das der Installations-Hinweis.
 */
export function PushPrompt() {
  const { profile } = useAuth()
  const settings = useSettings()
  const [state, setState] = useState<PushState | 'loading'>('loading')
  const [hidden, setHidden] = useState(snoozed)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!profile || hidden) return
    let alive = true
    pushState().then((s) => alive && setState(s))
    return () => {
      alive = false
    }
  }, [profile, hidden])

  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setHidden(true), 3500)
    return () => clearTimeout(t)
  }, [done])

  if (!profile || hidden || (state !== 'off' && !done)) return null

  if (done) {
    return (
      <div className="glass row push-prompt" role="status">
        <span className="badge badge--ink">
          <Icon name="check" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="row__title">Benachrichtigungen sind an</div>
          <div className="row__sub row__sub--wrap">Wir erinnern dich, bevor ein Wettschluss naht.</div>
        </div>
        <span />
      </div>
    )
  }

  const enable = async () => {
    const key = settings.data?.vapid_public_key
    if (!key) return setError('Push ist auf dem Server noch nicht eingerichtet.')
    setBusy(true)
    setError(null)
    try {
      await enablePush(key)
      setDone(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setState(await pushState())
    } finally {
      setBusy(false)
    }
  }

  const later = () => {
    snooze()
    setHidden(true)
  }

  return (
    <div className="glass push-prompt">
      <div className="row">
        <span className="badge badge--ink">
          <Icon name="bell" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="row__title">Benachrichtigungen aktivieren</div>
          <div className="row__sub row__sub--wrap">Damit du deine Tipps rechtzeitig abgibst: Erinnerung vor dem Wettschluss und deine Ergebnisse.</div>
        </div>
        <button type="button" className="icon-btn" aria-label="Später erinnern" title="Später" onClick={later}>
          <Icon name="close" />
        </button>
      </div>
      {error && (
        <p className="form__error push-prompt__error" role="alert">
          {error}
        </p>
      )}
      <div className="push-prompt__actions">
        <button type="button" className="btn btn--ink btn--sm" disabled={busy} onClick={enable}>
          <Icon name="bell" /> Jetzt aktivieren
        </button>
      </div>
    </div>
  )
}
