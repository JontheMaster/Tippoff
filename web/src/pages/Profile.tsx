import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'

export function Profile() {
  const [reminder, setReminder] = useState(true)

  return (
    <>
      <div className="page-title">
        <h1>Profil</h1>
        <p>Anmeldung mit Google, Apple oder E-Mail kommt in Etappe 3.</p>
      </div>

      <section className="section">
        <div className="glass list">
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
