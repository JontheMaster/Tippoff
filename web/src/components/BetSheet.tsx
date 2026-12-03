import { useEffect, useState } from 'react'
import { coins, fmtQuote, teamLabel } from '../lib/format'
import type { GameView, Side } from '../lib/game'
import { previewPayout } from '../lib/quote'
import { Icon } from './Icon'
import { useSheetSwipe } from '../lib/useSheetSwipe'

interface Props {
  game: GameView
  side: Side
  /** Verfügbares Guthaben inklusive eines schon gesetzten Einsatzes auf dieses Spiel */
  available: number
  minStake: number
  seed: number
  busy: boolean
  error: string | null
  onClose: () => void
  onConfirm: (stake: number) => void
  onCancelBet?: () => void
}

export function BetSheet({ game, side, available, minStake, seed, busy, error, onClose, onConfirm, onCancelBet }: Props) {
  const swipe = useSheetSwipe(onClose)
  const existing = game.myBet
  const [stake, setStake] = useState(() => Math.min(existing?.stake ?? 100, Math.max(available, minStake)))
  const team = teamLabel(side === 'home' ? game.home : game.guest)

  // Eigenen bisherigen Einsatz herausrechnen, sonst zählt er doppelt in der Vorschau
  const ownHome = existing?.side === 'home' ? existing.stake : 0
  const ownGuest = existing?.side === 'guest' ? existing.stake : 0
  const stakeSide = (side === 'home' ? game.stakeHome - ownHome : game.stakeGuest - ownGuest)
  const stakeOther = (side === 'home' ? game.stakeGuest - ownGuest : game.stakeHome - ownHome)
  const { quote, payout } = previewPayout(stake, stakeSide, stakeOther, seed)
  const tooPoor = available < minStake

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const set = (v: number) => setStake(Math.max(minStake, Math.min(available, Math.round(v))))

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={swipe} className="sheet" role="dialog" aria-modal="true" aria-labelledby="bet-title" onClick={(e) => e.stopPropagation()}>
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

        {tooPoor ? (
          <p className="form__error" style={{ marginTop: 18 }}>
            Du hast gerade nicht genug Coins. Montags gibt es Nachschub.
          </p>
        ) : (
          <>
            <div className="stake">
              <span className="stake__value num">{coins(stake)}</span>
              <span className="stake__unit">Coins Einsatz · verfügbar {coins(available)}</span>
            </div>

            <input
              className="range"
              type="range"
              min={minStake}
              max={available}
              step={10}
              value={stake}
              onChange={(e) => set(Number(e.target.value))}
              aria-label="Einsatz"
            />

            <div className="quick">
              {[10, 50, 100].map((v) => (
                <button key={v} type="button" onClick={() => set(v)}>
                  {v}
                </button>
              ))}
              <button type="button" onClick={() => set(available / 2)}>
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
          </>
        )}

        {error && (
          <p className="form__error" role="alert" style={{ marginBottom: 12 }}>
            {error}
          </p>
        )}

        <button type="button" className="btn btn--ink btn--block" disabled={busy || tooPoor} onClick={() => onConfirm(stake)}>
          {busy ? 'Einen Moment …' : existing ? 'Tipp ändern' : 'Tipp abgeben'}
          <Icon name="arrow" />
        </button>
        {existing && onCancelBet && (
          <button type="button" className="form__switch" style={{ display: 'block', margin: '14px auto 0' }} disabled={busy} onClick={onCancelBet}>
            Tipp zurückziehen ({coins(existing.stake)} Coins zurück)
          </button>
        )}
      </div>
    </div>
  )
}
