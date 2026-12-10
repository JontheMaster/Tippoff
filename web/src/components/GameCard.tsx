import { coins, fmtQuote, kickoff, teamLabel } from '../lib/format'
import type { GameView, Side } from '../lib/game'
import { quote } from '../lib/quote'
import { FormStrip } from './Form'
import { Icon } from './Icon'

interface Props {
  game: GameView
  seed?: number
  onPick: (side: Side) => void
  /** Formkurve öffnen (nur, wenn Daten da sind) */
  onForm?: () => void
}

export function GameCard({ game, seed, onPick, onForm }: Props) {
  const { day, time } = kickoff(game.kickoff)
  const pot = game.stakeHome + game.stakeGuest
  const sideChip = game.postSide === 'both' ? 'Vereinsduell' : game.postSide === 'home' ? 'Heimspiel' : 'Auswärts'
  const [resHome, resGuest] = (game.result ?? '').split(':').map(Number)
  const winner: Side | null = game.result ? (resHome > resGuest ? 'home' : resGuest > resHome ? 'guest' : null) : null

  const sides: { side: Side; name: string; stake: number; other: number; score?: number }[] = [
    { side: 'home', name: game.home, stake: game.stakeHome, other: game.stakeGuest, score: game.result ? resHome : undefined },
    { side: 'guest', name: game.guest, stake: game.stakeGuest, other: game.stakeHome, score: game.result ? resGuest : undefined },
  ]

  return (
    <article className={`glass game${game.locked ? ' game--locked' : ''}`}>
      <div className="game__top">
        <span className="chip" title={`${game.team} · ${game.league}`}>
          <Icon name="bolt" />
          <span className="chip__text">
            {game.team} · {game.league}
          </span>
        </span>
        <span className="chip chip--soft">{game.voided ? 'Annulliert' : game.cancelled ? 'Abgesagt' : sideChip}</span>
      </div>

      <div className="game__meta">
        <span>
          <Icon name="calendar" />
          {day}
        </span>
        <span>
          <Icon name="clock" />
          <span className="num">{time}</span>
        </span>
        <span>
          <Icon name="pin" />
          {game.venue}
        </span>
      </div>

      {sides.map((s) => {
        const mine = game.myBet?.side === s.side
        const share = pot > 0 ? Math.round((s.stake / pot) * 100) : 0
        const isPost = game.postSide === 'both' || s.side === game.postSide
        const sub = mine
          ? `Dein Tipp · ${coins(game.myBet!.stake)} Coins`
          : pot > 0
            ? `${share} % der Coins`
            : game.locked
              ? 'keine Tipps'
              : 'noch keine Tipps'
        return (
          <button
            key={s.side}
            type="button"
            className={`pick${mine ? ' pick--mine' : ''}${winner === s.side ? ' pick--winner' : ''}`}
            onClick={() => onPick(s.side)}
            disabled={game.locked}
            aria-pressed={mine}
          >
            <span className="pick__share" style={{ width: `${share}%` }} />
            <span className="pick__team">
              <span className="pick__name">
                {isPost && <i title="Unser Team" />}
                {teamLabel(s.name)}
              </span>
              <span className="pick__sub">{sub}</span>
            </span>
            <span className="pick__quote">
              {s.score !== undefined ? (
                <>
                  <strong className="num">{s.score}</strong>
                  <small>{winner === s.side ? 'Sieg' : 'Punkte'}</small>
                </>
              ) : (
                <>
                  <strong className="num">{fmtQuote(quote(s.stake, s.other, seed))}</strong>
                  <small>Quote</small>
                </>
              )}
            </span>
          </button>
        )
      })}

      {onForm && <FormStrip game={game} onOpen={onForm} />}

      {game.locked && game.publicBets && game.publicBets.length > 0 && (
        <div className="bets-list">
          {sides.map((s) => {
            const list = game.publicBets!.filter((b) => b.side === s.side)
            if (!list.length) return null
            return (
              <p key={s.side}>
                <b>{teamLabel(s.name)}:</b> {list.map((b) => `${b.is_me ? 'Du' : b.nickname} (${coins(b.stake)})`).join(', ')}
              </p>
            )
          })}
        </div>
      )}

      <div className="game__foot">
        <span>
          Topf <b className="num">{coins(pot)}</b> · {game.tips} {game.tips === 1 ? 'Tipp' : 'Tipps'}
        </span>
        <span>{game.locked ? (game.result ? 'Beendet' : 'Wettschluss vorbei') : `Wettschluss ${time} Uhr`}</span>
      </div>
    </article>
  )
}
