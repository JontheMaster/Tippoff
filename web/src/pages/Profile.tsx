import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAuth } from '../lib/auth-context'
import { supabase } from '../lib/supabase'

export function Profile() {
  const { session, isAdmin } = useAuth()
  const [reminder, setReminder] = useState(true)

  return (
    <>
      <div className="page-title">
        <h1>Profil</h1>
        <p>{session ? `Angemeldet als ${session.user.email}` : 'Du bist nicht angemeldet.'}</p>
      </div>

      <section className="section">
        <div className="glass list">
          {session ? (
            <button type="button" className="row row--link add-row" onClick={() => supabase.auth.signOut()}>
              <span className="badge">
                <Icon name="login" style={{ transform: 'scaleX(-1)' }} />
              </span>
              <span className="row__title">Abmelden</span>
              <span />
            </button>
          ) : (
            <Link to="/login" className="row row--link">
              <span className="badge badge--ink">
                <Icon name="login" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">Anmelden oder Konto erstellen</div>
                <div className="row__sub">Mit E-Mail und Passwort</div>
              </div>
              <Icon name="arrow" className="row__chevron" />
            </Link>
          )}
          <div className="row">
            <span className="badge badge--ink">
              <Icon name="bell" />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="row__title">Donnerstags-Erinnerung</div>
              <div className="row__sub">Do 18:00, wenn noch Tipps fehlen</div>
            </div>
            <button
              type="button"
              className="toggle"
              role="switch"
              aria-checked={reminder}
              aria-label="Donnerstags-Erinnerung"
              onClick={() => setReminder((r) => !r)}
            />
          </div>
          <div className="row">
            <span className="badge">
              <Icon name="share" />
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="row__title">Als App installieren</div>
              <div className="row__sub">iPhone: Teilen → „Zum Home-Bildschirm“</div>
            </div>
            <span />
          </div>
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
                <div className="row__title">Runden verwalten</div>
                <div className="row__sub">Spiele tauschen, neu würfeln, entfernen</div>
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

      <section className="section">
        <div className="glass note">
          <Icon name="info" />
          <span>
            Coins sind reines Spielgeld. Man kann sie weder kaufen noch gegen Geld oder Preise eintauschen.
          </span>
        </div>
      </section>
    </>
  )
}
