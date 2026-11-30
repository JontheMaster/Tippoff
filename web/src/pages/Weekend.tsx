import { useEffect, useState } from 'react'
import { BetSheet } from '../components/BetSheet'
import { GameCard } from '../components/GameCard'
import { Icon, Orb } from '../components/Icon'
import { demoBalance, demoRound, demoUpcoming, type DemoGame, type Side } from '../data/demo'
import { coins } from '../lib/format'

export function Weekend() {
  const [picking, setPicking] = useState<{ game: DemoGame; side: Side } | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  const games = demoRound.games
  const open = games.filter((g) => !g.myBet).length

  return (
    <>
      <section className="hero">
        <div className="hero__head">
          <span className="chip">
            <Icon name="bolt" />
            {demoRound.label} · {demoRound.range}
          </span>
          <span className="chip chip--warn">Vorschau · Beispieldaten</span>
        </div>
        <div className="hero__orb">
          <Orb xl />
        </div>
        <h1>
          Drei Spiele.
          <br />
          <em>Dein Riecher.</em>
        </h1>
        <p>Tippe, wer gewinnt. Wettschluss ist jeweils der Anwurf.</p>

        <div className="stats">
          <div className="glass stat">
            <span>Guthaben</span>
            <strong className="num">{coins(demoBalance)}</strong>
          </div>
          <div className="glass stat">
            <span>Offen</span>
            <strong className="num">
              {open}/{games.length}
            </strong>
          </div>
          <div className="glass stat">
            <span>Platz</span>
            <strong className="num">3.</strong>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="section__head">
          <h2>Dieses Wochenende</h2>
          <span>{games.length} Spiele</span>
        </div>
        <div className="stack">
          {games.map((g) => (
            <GameCard key={g.matchId} game={g} onPick={(side) => setPicking({ game: g, side })} />
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section__head">
          <h2>Kommende Wochenenden</h2>
          <span>noch nicht wettbar</span>
        </div>
        <div className="glass list">
          {demoUpcoming.map((w) => (
            <div className="row" key={w.range}>
              <span className="badge">
                <Icon name="calendar" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">{w.range}</div>
                <div className="row__sub">{w.games.join(' · ')}</div>
              </div>
              <span className="chip chip--plain">{w.games.length} Spiele</span>
            </div>
          ))}
        </div>
      </section>

      {picking && (
        <BetSheet
          game={picking.game}
          side={picking.side}
          balance={demoBalance}
          onClose={() => setPicking(null)}
          onConfirm={(stake) => {
            setPicking(null)
            setToast(`Demo: ${coins(stake)} Coins vorgemerkt. Echte Tipps ab Etappe 3.`)
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
