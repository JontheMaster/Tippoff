import { useEffect, useState } from 'react'
import type { DemoGame } from '../data/demo'
import { kickoff } from '../lib/format'

interface Props {
  label: string
  title: string
  games: DemoGame[]
  demo?: boolean
}

function untilText(ms: number) {
  if (ms <= 0) return 'läuft'
  const min = Math.floor(ms / 60000)
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  if (d > 0) return `in ${d} T ${h} Std`
  if (h > 0) return `in ${h} Std ${m} Min`
  return `in ${m} Min`
}

/** Kopf der Wettrunde: Datum, nächster Wettschluss und wie viele Spiele schon getippt sind. */
export function RoundHeader({ label, title, games, demo }: Props) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  const next = games
    .map((g) => ({ g, t: new Date(g.kickoff).getTime() }))
    .filter((x) => x.t > now)
    .sort((a, b) => a.t - b.t)[0]
  const tipped = games.filter((g) => g.myBet).length
  const nextKick = next ? kickoff(next.g.kickoff) : null

  return (
    <section className="glass round">
      <div className="round__top">
        <span className="round__eyebrow">{label}</span>
        {demo && <span className="chip chip--warn">Beispieldaten</span>}
      </div>

      <h1 className="round__title">{title}</h1>

      <div className="round__facts">
        <div>
          <span className="round__label">Nächster Wettschluss</span>
          {nextKick ? (
            <>
              <strong className="num">
                {nextKick.day.split(',')[0]} {nextKick.time}
              </strong>
              <span className="round__hint">
                <i className="live-dot" />
                {untilText(next!.t - now)}
              </span>
            </>
          ) : (
            <strong>Runde läuft</strong>
          )}
        </div>
        <div className="round__right">
          <span className="round__label">Getippt</span>
          <strong className="num">
            {tipped}
            <span className="round__of"> / {games.length}</span>
          </strong>
          <span className="round__hint">{tipped === games.length ? 'alles erledigt' : `${games.length - tipped} offen`}</span>
        </div>
      </div>

      <div className="progress" aria-hidden="true">
        {games.map((g) => (
          <span key={g.matchId} className={g.myBet ? 'progress__seg progress__seg--done' : 'progress__seg'} />
        ))}
      </div>
    </section>
  )
}
