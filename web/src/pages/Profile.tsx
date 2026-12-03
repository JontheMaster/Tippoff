import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { InstallSheet } from '../components/InstallSheet'
import { RulesSheet } from '../components/RulesSheet'
import { useAuth, type Profile as ProfileRow } from '../lib/auth-context'
import { useSettings } from '../lib/data'
import { coins } from '../lib/format'
import { runsInstalled } from '../lib/install'
import { disablePush, enablePush, pushState, type PushState } from '../lib/push'
import { supabase } from '../lib/supabase'
import { useToast } from '../lib/useToast'
import { useSheetSwipe } from '../lib/useSheetSwipe'

type Pref = 'remind_thursday' | 'notify_deadline' | 'notify_results' | 'email_fallback'

const PUSH_TEXT: Record<PushState | 'loading', string> = {
  loading: 'Wird geprüft …',
  on: 'Aktiv auf diesem Gerät',
  off: 'Für Erinnerungen und Ergebnisse',
  'ios-install': 'Auf dem iPhone nur in der installierten App',
  denied: 'In den Geräte-Einstellungen blockiert',
  unsupported: 'Dieser Browser kann keine Mitteilungen',
}

export function Profile() {
  const { session, profile, isAdmin, balance, refresh } = useAuth()
  const settings = useSettings()
  const [toast, setToast] = useToast()
  const [push, setPush] = useState<PushState | 'loading'>('loading')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Partial<Record<Pref, boolean>>>({})
  const [nickOpen, setNickOpen] = useState(false)
  const [installOpen, setInstallOpen] = useState(false)
  const [rulesOpen, setRulesOpen] = useState(false)

  useEffect(() => {
    if (!profile) return
    let alive = true
    pushState().then((s) => alive && setPush(s))
    return () => {
      alive = false
    }
  }, [profile])

  const pref = (p: Pref) => pending[p] ?? profile?.[p] ?? false

  const togglePref = async (p: Pref) => {
    const next = !pref(p)
    setPending((x) => ({ ...x, [p]: next }))
    const { error } = await supabase.rpc('update_my_settings', { [`p_${p}`]: next })
    await refresh()
    setPending((x) => {
      const rest = { ...x }
      delete rest[p]
      return rest
    })
    if (error) setToast(error.message)
  }

  const turnPushOn = async () => {
    const key = settings.data?.vapid_public_key
    if (!key) return setToast('Push ist auf dem Server noch nicht eingerichtet.')
    setBusy(true)
    try {
      await enablePush(key)
      setPush('on')
      setToast('Mitteilungen sind an. Probier die Testnachricht!')
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e))
      setPush(await pushState())
    } finally {
      setBusy(false)
    }
  }

  const turnPushOff = async () => {
    setBusy(true)
    try {
      await disablePush()
      setPush('off')
      setToast('Auf diesem Gerät kommen keine Mitteilungen mehr.')
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const sendTest = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('send_test_notification')
    setBusy(false)
    setToast(error ? error.message : 'Testnachricht ist unterwegs, sie kommt in ein paar Sekunden.')
  }

  const hour = settings.data?.reminder_hour ?? 18
  const mailReady = Boolean(settings.data?.mail_from)
  const email = session?.user.email
  const showInstall = !runsInstalled()

  return (
    <>
      <div className="page-title">
        <h1>{profile ? profile.nickname : 'Profil'}</h1>
        <p>
          {session
            ? `${profile && balance != null ? `${coins(balance)} Coins · ` : ''}angemeldet als ${email}`
            : 'Du bist nicht angemeldet.'}
        </p>
      </div>

      {profile && (
        <section className="section">
          <div className="section__head">
            <h2>Benachrichtigungen</h2>
          </div>
          <div className="glass list">
            <div className="row">
              <span className="badge badge--ink">
                <Icon name="bell" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">Mitteilungen</div>
                <div className="row__sub row__sub--wrap">{PUSH_TEXT[push]}</div>
              </div>
              {push === 'on' ? (
                <button
                  type="button"
                  className="toggle"
                  role="switch"
                  aria-checked="true"
                  aria-label="Mitteilungen auf diesem Gerät"
                  disabled={busy}
                  onClick={turnPushOff}
                />
              ) : push === 'off' ? (
                <button type="button" className="btn btn--ink btn--sm" disabled={busy} onClick={turnPushOn}>
                  Aktivieren
                </button>
              ) : push === 'ios-install' ? (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setInstallOpen(true)}>
                  So geht’s
                </button>
              ) : (
                <span />
              )}
            </div>
            {push === 'on' && (
              <button type="button" className="row row--link add-row" disabled={busy} onClick={sendTest}>
                <span className="badge">
                  <Icon name="bolt" />
                </span>
                <span className="row__title">Testnachricht senden</span>
                <span />
              </button>
            )}
            <PrefRow
              icon="calendar"
              title="Donnerstags-Erinnerung"
              sub={`Do ${hour}:00 Uhr, wenn noch Tipps fehlen`}
              checked={pref('remind_thursday')}
              onToggle={() => togglePref('remind_thursday')}
            />
            <PrefRow
              icon="clock"
              title="Wettschluss in 1 Stunde"
              sub="Kurz vor dem Anwurf, wenn dein Tipp fehlt"
              checked={pref('notify_deadline')}
              onToggle={() => togglePref('notify_deadline')}
            />
            <PrefRow
              icon="trophy"
              title="Ergebnisse"
              sub="Gewinn, Verlust und Erstattungen"
              checked={pref('notify_results')}
              onToggle={() => togglePref('notify_results')}
            />
            <PrefRow
              icon="info"
              title="E-Mail als Ersatz"
              sub={mailReady ? `Wenn Push nicht geht, an ${email}` : 'Wenn Push nicht geht. E-Mail-Versand ist noch nicht eingerichtet.'}
              checked={pref('email_fallback')}
              onToggle={() => togglePref('email_fallback')}
            />
          </div>
        </section>
      )}

      <section className="section">
        <div className="section__head">
          <h2>Spielregeln</h2>
        </div>
        <div className="glass list">
          <button type="button" className="row row--link add-row" onClick={() => setRulesOpen(true)}>
            <span className="badge badge--ink">
              <Icon name="coin" />
            </span>
            <span style={{ minWidth: 0, textAlign: 'left' }}>
              <span className="row__title" style={{ display: 'block' }}>
                So funktioniert die Quote
              </span>
              <span className="row__sub" style={{ display: 'block' }}>
                Topf, Quote und Auszahlung erklärt
              </span>
            </span>
            <Icon name="arrow" className="row__chevron" />
          </button>
        </div>
      </section>

      <section className="section">
        <div className="section__head">
          <h2>Konto</h2>
        </div>
        <div className="glass list">
          {!session && (
            <Link to="/login" className="row row--link">
              <span className="badge badge--ink">
                <Icon name="login" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">Anmelden oder Konto erstellen</div>
                <div className="row__sub">Mit Google oder E-Mail</div>
              </div>
              <Icon name="arrow" className="row__chevron" />
            </Link>
          )}
          {profile && (
            <button type="button" className="row row--link add-row" onClick={() => setNickOpen(true)}>
              <span className="badge">
                <Icon name="user" />
              </span>
              <span style={{ minWidth: 0, textAlign: 'left' }}>
                <span className="row__title" style={{ display: 'block' }}>
                  Spitzname ändern
                </span>
                <span className="row__sub" style={{ display: 'block' }}>
                  So sehen dich die anderen in der Rangliste
                </span>
              </span>
              <Icon name="arrow" className="row__chevron" />
            </button>
          )}
          {showInstall && (
            <button type="button" className="row row--link add-row" onClick={() => setInstallOpen(true)}>
              <span className="badge">
                <Icon name="home" />
              </span>
              <span style={{ minWidth: 0, textAlign: 'left' }}>
                <span className="row__title" style={{ display: 'block' }}>
                  Als App installieren
                </span>
                <span className="row__sub" style={{ display: 'block' }}>
                  Auf den Home-Bildschirm, ohne App Store
                </span>
              </span>
              <Icon name="arrow" className="row__chevron" />
            </button>
          )}
          {session && (
            <button type="button" className="row row--link add-row" onClick={() => supabase.auth.signOut()}>
              <span className="badge">
                <Icon name="login" style={{ transform: 'scaleX(-1)' }} />
              </span>
              <span className="row__title">Abmelden</span>
              <span />
            </button>
          )}
        </div>
      </section>

      <section className="section">
        <div className="section__head">
          <h2>Verwaltung</h2>
        </div>
        <div className="glass list">
          {isAdmin && (
            <Link to="/admin" className="row row--link">
              <span className="badge badge--ink">
                <Icon name="dice" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">Admin-Bereich</div>
                <div className="row__sub">Runden, Ergebnisse, Codes, Einstellungen</div>
              </div>
              <Icon name="arrow" className="row__chevron" />
            </Link>
          )}
          <Link to="/spiele" className="row row--link">
            <span className="badge">
              <Icon name="calendar" />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="row__title">Spielübersicht</div>
              <div className="row__sub">Alle tippbaren Spiele der nächsten Wochenenden</div>
            </div>
            <Icon name="arrow" className="row__chevron" />
          </Link>
        </div>
      </section>

      {nickOpen && profile && (
        <NicknameSheet
          profile={profile}
          onClose={() => setNickOpen(false)}
          onSaved={async () => {
            await refresh()
            setNickOpen(false)
            setToast('Spitzname geändert.')
          }}
        />
      )}
      {installOpen && <InstallSheet onClose={() => setInstallOpen(false)} />}
      {rulesOpen && <RulesSheet settings={settings.data} onClose={() => setRulesOpen(false)} />}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}

function PrefRow({ icon, title, sub, checked, onToggle }: { icon: IconName; title: string; sub: string; checked: boolean; onToggle: () => void }) {
  return (
    <div className="row">
      <span className="badge">
        <Icon name={icon} />
      </span>
      <div style={{ minWidth: 0 }}>
        <div className="row__title">{title}</div>
        <div className="row__sub row__sub--wrap">{sub}</div>
      </div>
      <button type="button" className="toggle" role="switch" aria-checked={checked} aria-label={title} onClick={onToggle} />
    </div>
  )
}

function NicknameSheet({ profile, onClose, onSaved }: { profile: ProfileRow; onClose: () => void; onSaved: () => Promise<void> }) {
  const swipe = useSheetSwipe(onClose)
  const [nickname, setNickname] = useState(profile.nickname)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = nickname.trim()
    if (value === profile.nickname) return onClose()
    setBusy(true)
    const { error: err } = await supabase.rpc('update_my_settings', { p_nickname: value })
    setBusy(false)
    if (err) return setError(err.message)
    await onSaved()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={swipe} className="sheet" role="dialog" aria-modal="true" aria-labelledby="nick-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__grip" />
        <h3 id="nick-title">Spitzname ändern</h3>
        <p className="sheet__sub">2 bis 20 Zeichen. Er erscheint in der Rangliste und bei den Tipps der anderen.</p>
        <form className="stack-form" onSubmit={submit} noValidate>
          <label className="field">
            Spitzname
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} autoComplete="nickname" autoFocus />
          </label>
          {error && (
            <p className="form__error" role="alert">
              {error}
            </p>
          )}
          <div className="confirm-actions" style={{ marginTop: 4 }}>
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Abbrechen
            </button>
            <button type="submit" className="btn btn--ink" disabled={busy || nickname.trim().length < 2}>
              Speichern
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
