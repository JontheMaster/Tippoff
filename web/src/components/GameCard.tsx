import type { DemoGame, Side } from '../data/demo'
import { coins, fmtQuote, kickoff, teamLabel } from '../lib/format'
import { quote } from '../lib/quote'
import { Icon } from './Icon'

interface Props {
  game: DemoGame
  onPick: (side: Side) => void
}

export function GameCard({ game, onPick }: Props) {
  const { day, time } = kickoff(game.kickoff)
  const pot = game.stakeHome + game.stakeGuest
  const sideChip = game.postSide === 'both' ? 'Vereinsduell' : game.postSide === 'home' ? 'Heimspiel' : 'Auswärts'

  const sides: { side: Side; name: string; stake: number; other: number }[] = [
    { side: 'home', name: game.home, stake: game.stakeHome, other: game.stakeGuest },
    { side: 'guest', name: game.guest, stake: game.stakeGuest, other: game.stakeHome },
  ]

  return (
    <article className="glass game">
      <div className="game__top">
        <span className="chip">
          <Icon name="bolt" />
          {game.team} · {game.league}
        </span>
        <span className="chip chip--soft">{sideChip}</span>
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
        return (
          <button
            key={s.side}
            type="button"
            className={mine ? 'pick pick--mine' : 'pick'}
            onClick={() => onPick(s.side)}
            aria-pressed={mine}
          >
            <span className="pick__share" style={{ width: `${share}%` }} />
            <span className="pick__team">
              <span className="pick__name">
                {isPost && <i title="Unser Team" />}
                {teamLabel(s.name)}
              </span>
              <span className="pick__sub">
                {mine ? `Dein Tipp · ${coins(game.myBet!.stake)} Coins` : pot > 0 ? `${share} % der Coins` : 'noch keine Tipps'}
              </span>
            </span>
            <span className="pick__quote">
              <strong className="num">{fmtQuote(quote(s.stake, s.other))}</strong>
              <small>Quote</small>
            </span>
          </button>
        )
      })}

      <div className="game__foot">
        <span>
          Topf <b className="num">{coins(pot)}</b> · {game.tips} {game.tips === 1 ? 'Tipp' : 'Tipps'}
        </span>
        <span>Wettschluss {time} Uhr</span>
      </div>
    </article>
  )
}
