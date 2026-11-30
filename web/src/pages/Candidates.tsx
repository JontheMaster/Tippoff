import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useCandidates, useLastSync, type Candidate } from '../lib/data'
import { kickoff } from '../lib/format'
import { byWeekend, opponentLabel, ourLabel, weekendTitle } from '../lib/labels'

const dateTimeFmt = new Intl.DateTimeFormat('de-DE', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
})

function GameRow({ g }: { g: Candidate }) {
  const { day, time } = kickoff(g.kickoff_at)
  return (
    <div className="row">
      <span className="badge badge--ink team-badge">{g.our_side === 'both' ? '⇄' : ourLabel(g)}</span>
      <div style={{ minWidth: 0 }}>
        <div className="row__title">{g.our_side === 'both' ? ourLabel(g) : opponentLabel(g)}</div>
        <div className="row__sub">
          {g.class_name ?? g.league_name}
          {g.venue?.name ? ` · ${g.venue.name}` : ''}
        </div>
      </div>
      <div className="row__end">
        <div className="num">{g.kickoff_time_set ? time : 'offen'}</div>
        <div className="row__sub">{day.split(',')[0]}</div>
      </div>
    </div>
  )
}

export function Candidates() {
  const { data, error, loading } = useCandidates()
  const sync = useLastSync()
  const last = sync.data?.[0]?.finished_at
  const weekends = byWeekend(data ?? []).slice(0, 4)

  return (
    <>
      <div className="page-title">
        <Link to="/profil" className="back-link">
          <Icon name="arrow" style={{ transform: 'rotate(-135deg)' }} /> Profil
        </Link>
        <h1>Spielübersicht</h1>
        <p>Alle tippbaren Spiele (U14 bis Senioren) der nächsten Wochenenden, live aus dem Spielplan.</p>
      </div>

      <div className="glass note" style={{ marginTop: 16 }}>
        <Icon name="clock" />
        <span>{last ? `Zuletzt aktualisiert ${dateTimeFmt.format(new Date(last))} Uhr` : 'Noch kein Abgleich gelaufen.'}</span>
      </div>

      {loading && <p className="muted-line">Lade Spiele …</p>}
      {error && <p className="muted-line">Spiele konnten nicht geladen werden: {error}</p>}
      {!loading && !error && weekends.length === 0 && <p className="muted-line">Keine anstehenden Spiele gefunden.</p>}

      {weekends.map((w) => (
        <section className="section" key={w.start}>
          <div className="section__head">
            <h2>{weekendTitle(w.start)}</h2>
            <span>{w.games.length} Spiele</span>
          </div>
          <div className="glass list">
            {w.games.map((g) => (
              <GameRow key={g.match_id} g={g} />
            ))}
          </div>
        </section>
      ))}
    </>
  )
}
