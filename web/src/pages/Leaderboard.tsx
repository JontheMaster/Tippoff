import { Orb } from '../components/Icon'
import { demoLeaderboard } from '../data/demo'
import { coins, signed } from '../lib/format'

export function Leaderboard() {
  const [first, second, third] = demoLeaderboard
  const podium = [
    { p: second, place: 2 },
    { p: first, place: 1 },
    { p: third, place: 3 },
  ]

  return (
    <>
      <div className="page-title">
        <h1>Rangliste</h1>
        <p>Saison 2026/27 · Coins gesamt</p>
      </div>

      <div className="podium">
        {podium.map(({ p, place }) => (
          <div key={p.nick} className={`glass podium__slot ${place === 1 ? 'podium__slot--1' : ''}`}>
            <Orb size={place === 1 ? 44 : 34} />
            <strong>{p.nick}</strong>
            <span className="num">{coins(p.coins)}</span>
          </div>
        ))}
      </div>

      <section className="section">
        <div className="section__head">
          <h2>Alle Tipper</h2>
          <span>Woche</span>
        </div>
        <div className="glass list">
          {demoLeaderboard.map((p, i) => (
            <div className="row" key={p.nick} style={p.me ? { background: 'var(--accent-tint)' } : undefined}>
              <span className={i === 0 ? 'badge badge--ink' : 'badge'}>{i + 1}</span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">{p.nick}</div>
                <div className="row__sub num">{coins(p.coins)} Coins</div>
              </div>
              <span className={`row__end num ${p.week > 0 ? 'pos' : p.week < 0 ? 'neg' : ''}`}>
                {p.week === 0 ? '±0' : signed(p.week)}
              </span>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
