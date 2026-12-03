import type { FormGame, TeamForm } from '../lib/data'
import { teamLabel } from '../lib/format'
import { isForfeit, shortDate, type GameView } from '../lib/game'
import { Icon } from './Icon'
import { useSheetSwipe } from '../lib/useSheetSwipe'

const won = (g: FormGame) => g.for > g.against

/** Fünf Kästchen S/N, ältestes Spiel links, neuestes rechts. Fehlende Spiele bleiben leer. */
function FormDots({ last }: { last: FormGame[] }) {
  const games = [...last].reverse()
  const empty = Math.max(0, 5 - games.length)
  const label = games.length ? `Letzte Spiele: ${games.map((g) => (won(g) ? 'Sieg' : 'Niederlage')).join(', ')}` : 'Noch keine Spiele'
  return (
    <span className="form-dots" role="img" aria-label={label}>
      {Array.from({ length: empty }, (_, i) => (
        <span key={`leer-${i}`} className="form-dot form-dot--empty" />
      ))}
      {games.map((g, i) => (
        <span key={i} className={`form-dot ${won(g) ? 'form-dot--win' : 'form-dot--loss'}`}>
          {won(g) ? 'S' : 'N'}
        </span>
      ))}
    </span>
  )
}

const hasForm = (t: TeamForm) => t.last.length > 0 || t.rank != null

/** Kompakte Formkurve in der Spielkarte; ein Tipp öffnet die Details. */
export function FormStrip({ game, onOpen }: { game: GameView; onOpen: () => void }) {
  const f = game.form
  if (!f || (!hasForm(f.home) && !hasForm(f.guest))) return null
  const rows = [
    { key: 'home', name: game.home, t: f.home },
    { key: 'guest', name: game.guest, t: f.guest },
  ]
  return (
    <button type="button" className="form-strip" onClick={onOpen}>
      <span className="form-strip__row form-strip__head">
        <span>Formkurve</span>
        <span>Letzte 5</span>
        <span>Platz</span>
      </span>
      {rows.map((r) => (
        <span className="form-strip__row" key={r.key}>
          <span className="form-strip__name">{teamLabel(r.name)}</span>
          <FormDots last={r.t.last} />
          <span className="form-strip__rank num" title={r.t.rank ? `Tabellenplatz ${r.t.rank}` : 'ohne Tabellenplatz'}>
            {r.t.rank ? `${r.t.rank}.` : '–'}
          </span>
        </span>
      ))}
      <span className="form-strip__more">
        Details und Tabelle <Icon name="arrow" />
      </span>
    </button>
  )
}

function TeamBlock({ name, t }: { name: string; t: TeamForm }) {
  return (
    <section className="form-block">
      <div className="form-block__head">
        <h4>{teamLabel(name)}</h4>
        <span>
          {t.rank ? `Platz ${t.rank}` : 'ohne Tabelle'}
          {t.wins != null && t.losses != null ? ` · Bilanz ${t.wins}–${t.losses}` : ''}
        </span>
      </div>
      {t.last.length ? (
        <ul className="form-list">
          {t.last.map((g, i) => (
            <li key={i}>
              <span className={`form-dot ${won(g) ? 'form-dot--win' : 'form-dot--loss'}`}>{won(g) ? 'S' : 'N'}</span>
              <span className="form-list__opp">
                {g.home ? 'vs.' : 'bei'} {teamLabel(g.opponent)}
                {isForfeit(g) && <small> · kampflos</small>}
              </span>
              <span className="form-list__score num">
                {g.for}:{g.against}
              </span>
              <span className="form-list__date num">{shortDate(g.date)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="form-empty">Noch keine Ligaspiele in dieser Saison.</p>
      )}
    </section>
  )
}

/** Details: letzte 5 Ligaspiele beider Teams, Tabellenplatz, direkter Vergleich. */
export function FormSheet({ game, onClose }: { game: GameView; onClose: () => void }) {
  const swipe = useSheetSwipe(onClose)
  const f = game.form
  if (!f) return null
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={swipe} className="sheet sheet--scroll" role="dialog" aria-modal="true" aria-labelledby="form-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__grip" />
        <h3 id="form-title">Formkurve</h3>
        <p className="sheet__sub">
          {game.team} · {game.league} · die letzten Ligaspiele vor diesem Spiel, neueste zuerst
        </p>

        <TeamBlock name={game.home} t={f.home} />
        <TeamBlock name={game.guest} t={f.guest} />

        {f.table?.length > 0 && (
          <section className="form-block">
            <div className="form-block__head">
              <h4>Tabelle</h4>
              <span>{f.table.length} Teams</span>
            </div>
            <ol className="form-table">
              <li className="form-table__row form-table__head" aria-hidden="true">
                <span>Pl.</span>
                <span>Team</span>
                <span>S–N</span>
              </li>
              {f.table.map((r) => {
                const playing = r.team_id === f.home_id || r.team_id === f.guest_id
                return (
                  <li key={r.team_id} className={`form-table__row${playing ? ' form-table__row--hl' : ''}`}>
                    <span className="num">{r.rank}.</span>
                    <span className="form-table__name">{teamLabel(r.name)}</span>
                    <span className="num">
                      {r.wins}–{r.losses}
                    </span>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        <section className="form-block">
          <div className="form-block__head">
            <h4>Direkter Vergleich</h4>
            <span>diese Saison</span>
          </div>
          {f.h2h.length ? (
            <ul className="form-list">
              {f.h2h.map((h, i) => (
                <li key={i} className="form-list__h2h">
                  <span className="form-list__opp">
                    <span className={h.result_home > h.result_guest ? 'form-winner' : undefined}>{teamLabel(h.home)}</span>
                    {' – '}
                    <span className={h.result_guest > h.result_home ? 'form-winner' : undefined}>{teamLabel(h.guest)}</span>
                  </span>
                  <span className="form-list__score num">
                    {h.result_home}:{h.result_guest}
                  </span>
                  <span className="form-list__date num">{shortDate(h.date)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="form-empty">In dieser Saison haben die beiden noch nicht gegeneinander gespielt.</p>
          )}
        </section>

        <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: 20 }} onClick={onClose}>
          Schließen
        </button>
      </div>
    </div>
  )
}
