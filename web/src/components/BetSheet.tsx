import { useEffect, useState } from 'react'
import type { DemoGame, Side } from '../data/demo'
import { coins, fmtQuote, teamLabel } from '../lib/format'
import { previewPayout } from '../lib/quote'
import { Icon } from './Icon'

interface Props {
  game: DemoGame
  side: Side
  balance: number
  onClose: () => void
  onConfirm: (stake: number) => void
}

const MIN = 10

export function BetSheet({ game, side, balance, onClose, onConfirm }: Props) {
  const [stake, setStake] = useState(Math.min(100, balance))
  const team = teamLabel(side === 'home' ? game.home : game.guest)
  const stakeSide = side === 'home' ? game.stakeHome : game.stakeGuest
  const stakeOther = side === 'home' ? game.stakeGuest : game.stakeHome
  const { quote, payout } = previewPayout(stake, stakeSide, stakeOther)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (v: number) => setStake(Math.max(MIN, Math.min(balance, Math.round(v))))

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bet-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet__grip" />
        <span className="chip">
          <Icon name="bolt" />
          {game.team} · {game.league}
        </span>
        <h3 id="bet-title" style={{ marginTop: 12 }}>
          Tipp: {team} gewinnt
        </h3>
        <p className="sheet__sub">
          {teamLabel(game.home)} – {teamLabel(game.guest)}
        </p>

        <div className="stake">
          <span className="stake__value num">{coins(stake)}</span>
          <span className="stake__unit">Coins Einsatz</span>
        </div>

        <input
          className="range"
          type="range"
          min={MIN}
          max={balance}
          step={10}
          value={stake}
          onChange={(e) => set(Number(e.target.value))}
          aria-label="Einsatz"
        />

        <div className="quick">
          <button type="button" onClick={() => set(10)}>
            10
          </button>
          <button type="button" onClick={() => set(50)}>
            50
          </button>
          <button type="button" onClick={() => set(100)}>
            100
          </button>
          <button type="button" onClick={() => set(balance / 2)}>
            Hälfte
          </button>
        </div>

        <div className="payout">
          <div>
            <span>Möglicher Gewinn</span>
            <small>
              Quote jetzt <span className="num">{fmtQuote(quote)}</span> · endgültig zum Anwurf
            </small>
          </div>
          <strong className="num">{coins(payout)}</strong>
        </div>

        <button type="button" className="btn btn--ink btn--block" onClick={() => onConfirm(stake)}>
          Tipp abgeben
          <Icon name="arrow" />
        </button>
      </div>
    </div>
  )
}
