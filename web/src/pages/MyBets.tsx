import { Icon } from '../components/Icon'
import { demoHistory, demoRound } from '../data/demo'
import { coins, signed, teamLabel } from '../lib/format'

export function MyBets() {
  const open = demoRound.games.filter((g) => g.myBet)

  return (
    <>
      <div className="page-title">
        <h1>Meine Tipps</h1>
        <p>Offene Tipps kannst du bis zum Anwurf ändern.</p>
      </div>

      <section className="section">
        <div className="section__head">
          <h2>Offen</h2>
          <span>{open.length}</span>
        </div>
        <div className="glass list">
          {open.map((g) => (
            <div className="row" key={g.matchId}>
              <span className="badge badge--ink">
                <Icon name="ticket" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">{teamLabel(g.myBet!.side === 'home' ? g.home : g.guest)}</div>
                <div className="row__sub">
                  {g.team} · {teamLabel(g.home)} – {teamLabel(g.guest)}
                </div>
              </div>
              <span className="row__end num">{coins(g.myBet!.stake)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section__head">
          <h2>Abgerechnet</h2>
          <span>letzte Runden</span>
        </div>
        <div className="glass list">
          {demoHistory.map((h) => (
            <div className="row" key={h.title}>
              <span className="badge">
                <Icon name={h.status === 'won' ? 'check' : h.status === 'lost' ? 'close' : 'info'} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">{h.title}</div>
                <div className="row__sub">{h.sub}</div>
              </div>
              <span className={`row__end num ${h.result > 0 ? 'pos' : h.result < 0 ? 'neg' : ''}`}>
                {h.result === 0 ? '±0' : signed(h.result)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
