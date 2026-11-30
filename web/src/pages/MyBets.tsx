import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { useAuth } from '../lib/auth-context'
import { useMyBets, type LedgerRow, type MyBet } from '../lib/data'
import { coins, kickoff, signed, teamLabel } from '../lib/format'
import { ourLabel } from '../lib/labels'

const dateFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' })

const reasonText: Record<LedgerRow['reason'], string> = {
  start: 'Startguthaben',
  weekly: 'Wochengeld',
  floor: 'Auffüllung',
  bet: 'Einsatz',
  payout: 'Gewinn',
  refund: 'Erstattung',
  correction: 'Korrektur',
}

function betTitle(b: MyBet) {
  const picked = teamLabel(b.side === 'home' ? b.home_name : b.guest_name)
  return `${picked} gewinnt`
}

function betSub(b: MyBet) {
  const { day, time } = kickoff(b.kickoff_at)
  const match = b.our_side === 'both' ? ourLabel(b) : `${teamLabel(b.home_name)} – ${teamLabel(b.guest_name)}`
  const result = b.result_home != null ? ` · ${b.result_home}:${b.result_guest}` : ''
  return `${match} · ${day.split(',')[0]} ${time}${result}`
}

function statusOf(b: MyBet): { icon: IconName; value: string; tone: string } {
  if (b.status === 'won') return { icon: 'check', value: signed((b.payout ?? 0) - b.stake), tone: 'pos' }
  if (b.status === 'lost') return { icon: 'close', value: signed(-b.stake), tone: 'neg' }
  if (b.status === 'refunded') return { icon: 'info', value: '±0', tone: '' }
  return { icon: 'ticket', value: coins(b.stake), tone: '' }
}

export function MyBets() {
  const { session, profile } = useAuth()
  const { data, loading, error } = useMyBets(profile ? session?.user.id : undefined)

  if (!session || !profile) {
    return (
      <>
        <div className="page-title">
          <h1>Meine Tipps</h1>
          <p>Melde dich an, um zu tippen und deine Tipps zu sehen.</p>
        </div>
        <Link to="/login" className="btn btn--ink btn--block" style={{ marginTop: 20 }}>
          <Icon name="login" /> Anmelden
        </Link>
      </>
    )
  }

  const open = (data?.bets ?? []).filter((b) => b.status === 'open')
  const done = (data?.bets ?? []).filter((b) => b.status !== 'open')

  return (
    <>
      <div className="page-title">
        <h1>Meine Tipps</h1>
        <p>Offene Tipps kannst du bis zum Anwurf ändern oder zurückziehen.</p>
      </div>

      {loading && <p className="muted-line">Lade deine Tipps …</p>}
      {error && <p className="muted-line">Tipps konnten nicht geladen werden: {error}</p>}

      <section className="section">
        <div className="section__head">
          <h2>Offen</h2>
          <span>{open.length}</span>
        </div>
        {open.length === 0 ? (
          <div className="glass note">
            <Icon name="ball" />
            <span>
              Noch nichts offen. <Link to="/">Zu den Spielen</Link>
            </span>
          </div>
        ) : (
          <div className="glass list">
            {open.map((b) => (
              <div className="row" key={b.id}>
                <span className="badge badge--ink">
                  <Icon name="ticket" />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="row__title">{betTitle(b)}</div>
                  <div className="row__sub">{betSub(b)}</div>
                </div>
                <span className="row__end num">{coins(b.stake)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {done.length > 0 && (
        <section className="section">
          <div className="section__head">
            <h2>Abgerechnet</h2>
            <span>Gewinn/Verlust</span>
          </div>
          <div className="glass list">
            {done.map((b) => {
              const st = statusOf(b)
              return (
                <div className="row" key={b.id}>
                  <span className="badge">
                    <Icon name={st.icon} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="row__title">{betTitle(b)}</div>
                    <div className="row__sub">{b.status === 'refunded' ? `Erstattet: ${b.refund_reason ?? 'Spiel fällt aus'}` : betSub(b)}</div>
                  </div>
                  <span className={`row__end num ${st.tone}`}>{st.value}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {(data?.ledger.length ?? 0) > 0 && (
        <section className="section">
          <div className="section__head">
            <h2>Buchungen</h2>
            <span>letzte {data!.ledger.length}</span>
          </div>
          <div className="glass list">
            {data!.ledger.map((l) => (
              <div className="row" key={l.id}>
                <span className="badge">
                  <Icon name="coin" />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="row__title">{reasonText[l.reason]}</div>
                  <div className="row__sub">
                    {dateFmt.format(new Date(l.created_at))}
                    {l.note && l.note !== reasonText[l.reason] ? ` · ${l.note}` : ''}
                  </div>
                </div>
                <span className={`row__end num ${l.amount > 0 ? 'pos' : l.amount < 0 ? 'neg' : ''}`}>{signed(l.amount)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
