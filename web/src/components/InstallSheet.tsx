import { useState } from 'react'
import {
  dismissInstallHint,
  installHintDismissed,
  installPlatform,
  promptInstall,
  runsInstalled,
  useCanPromptInstall,
} from '../lib/install'
import { Icon } from './Icon'
import { useSheetSwipe } from '../lib/useSheetSwipe'

/** Anleitung „Als App installieren“ für iPhone, Android und Rechner. */
export function InstallSheet({ onClose }: { onClose: () => void }) {
  const swipe = useSheetSwipe(onClose)
  const platform = installPlatform()
  const canPrompt = useCanPromptInstall()

  const install = async () => {
    if (await promptInstall()) onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={swipe} className="sheet" role="dialog" aria-modal="true" aria-labelledby="install-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__grip" />
        <h3 id="install-title">{platform === 'ios' ? 'Tippoff aufs iPhone' : platform === 'android' ? 'Tippoff aufs Handy' : 'Tippoff als App'}</h3>
        <p className="sheet__sub">
          Wie eine richtige App auf dem Home-Bildschirm, ohne App Store.
          {platform === 'ios' && ' Nur so kommen auf dem iPhone Erinnerungen an.'}
        </p>

        {canPrompt ? (
          <button type="button" className="btn btn--ink btn--block" style={{ marginTop: 20 }} onClick={install}>
            <Icon name="plus" /> Jetzt installieren
          </button>
        ) : platform === 'ios' ? (
          <ol className="steps">
            <li>
              <span>
                Tippe in Safari unten auf <Icon name="share" className="inline-icon" /> <b>Teilen</b>.
              </span>
            </li>
            <li>
              <span>
                Wähle <Icon name="plus" className="inline-icon" /> <b>„Zum Home-Bildschirm“</b>. Eventuell musst du dafür etwas nach unten scrollen.
              </span>
            </li>
            <li>
              <span>
                Tippe oben rechts auf <b>„Hinzufügen“</b>.
              </span>
            </li>
            <li>
              <span>Öffne Tippoff über das neue Symbol und melde dich dort einmal an.</span>
            </li>
          </ol>
        ) : platform === 'android' ? (
          <ol className="steps">
            <li>
              <span>
                Tippe in Chrome oben rechts auf <b>⋮</b> (Menü).
              </span>
            </li>
            <li>
              <span>
                Wähle <b>„App installieren“</b> oder <b>„Zum Startbildschirm hinzufügen“</b>.
              </span>
            </li>
            <li>
              <span>
                Bestätige mit <b>„Installieren“</b>.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="steps">
            <li>
              <span>
                <b>Chrome oder Edge:</b> rechts in der Adressleiste auf das Installieren-Symbol klicken.
              </span>
            </li>
            <li>
              <span>
                <b>Safari auf dem Mac:</b> im Menü Ablage → „Zum Dock hinzufügen“.
              </span>
            </li>
          </ol>
        )}

        <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: 20 }} onClick={onClose}>
          Fertig
        </button>
      </div>
    </div>
  )
}

/** Hinweis beim Öffnen im Handy-Browser, bis man installiert oder ihn wegklickt. */
export function InstallBanner() {
  const platform = installPlatform()
  const canPrompt = useCanPromptInstall()
  const [hidden, setHidden] = useState(() => runsInstalled() || installHintDismissed())
  const [open, setOpen] = useState(false)

  if (hidden || platform === 'desktop') return null

  const dismiss = () => {
    dismissInstallHint()
    setHidden(true)
  }

  const action = async () => {
    if (canPrompt) {
      if (await promptInstall()) setHidden(true)
    } else {
      setOpen(true)
    }
  }

  return (
    <>
      <div className="glass row install-banner">
        <span className="badge badge--ink">
          <Icon name="home" />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="row__title">Tippoff als App</div>
          <div className="row__sub">Mit Erinnerungen</div>
        </div>
        <div className="actions">
          <button type="button" className="btn btn--ink btn--sm" onClick={action}>
            {canPrompt ? 'Installieren' : 'So geht’s'}
          </button>
          <button type="button" className="icon-btn" aria-label="Hinweis ausblenden" title="Ausblenden" onClick={dismiss}>
            <Icon name="close" />
          </button>
        </div>
      </div>
      {open && <InstallSheet onClose={() => setOpen(false)} />}
    </>
  )
}
