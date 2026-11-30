import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAuth } from '../lib/auth-context'
import { useLeaderboard } from '../lib/data'
import { coins, signed } from '../lib/format'

export function Leaderboard() {
  const { session, profile } = useAuth()
  const { data, loading, error } = useLeaderboard(profile ? session?.user.id : undefined)

  if (!session || !profile) {
    return (
      <>
        <div className="page-title">
          <h1>Rangliste</h1>
          <p>Die Rangliste sehen alle, die mittippen.</p>
        </div>
        <Link to="/login" className="btn btn--ink btn--block" style={{ marginTop: 20 }}>
          <Icon name="login" /> Anmelden
        </Link>
      </>
    )
  }

  const rows = data ?? []
  const [first, second, third] = rows
  const podium = [
    { p: second, place: 2 },
    { p: first, place: 1 },
    { p: third, place: 3 },
  ].filter((x) => x.p)

  return (
    <>
      <div className="page-title">
        <h1>Rangliste</h1>
        <p>Coins gesamt · daneben der Gewinn dieser Woche</p>
      </div>

      {loading && <p className="muted-line">Lade Rangliste …</p>}
      {error && <p className="muted-line">Rangliste konnte nicht geladen werden: {error}</p>}

      {rows.length >= 3 && (
        <div className="podium">
          {podium.map(({ p, place }) => (
            <div key={p!.nickname} className={`glass podium__slot ${place === 1 ? 'podium__slot--1' : ''}`}>
              <div className="avatar">{p!.nickname.slice(0, 1).toUpperCase()}</div>
              <strong>{p!.is_me ? 'Du' : p!.nickname}</strong>
              <span className="num">{coins(p!.coins)}</span>
            </div>
          ))}
        </div>
      )}

      <section className="section">
        <div className="section__head">
          <h2>Alle Tipper</h2>
          <span>{rows.length}</span>
        </div>
        <div className="glass list">
          {rows.map((p, i) => (
            <div className="row" key={p.nickname} style={p.is_me ? { background: 'var(--accent-tint)' } : undefined}>
              <span className={i === 0 ? 'badge badge--ink' : 'badge'}>{i + 1}</span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">
                  {p.nickname}
                  {p.is_me ? ' (du)' : ''}
                </div>
                <div className="row__sub num">{coins(p.coins)} Coins</div>
              </div>
              <span className={`row__end num ${p.week > 0 ? 'pos' : p.week < 0 ? 'neg' : ''}`}>{p.week === 0 ? '±0' : signed(p.week)}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}
