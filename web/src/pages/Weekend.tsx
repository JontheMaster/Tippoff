import { useEffect, useState } from 'react'
import { BetSheet } from '../components/BetSheet'
import { GameCard } from '../components/GameCard'
import { Icon } from '../components/Icon'
import { RoundHeader } from '../components/RoundHeader'
import { demoBalance, type DemoGame, type Side } from '../data/demo'
import { useRounds, type RoundGame } from '../lib/data'
import { opponentLabel, ourLabel, weekendTitle } from '../lib/labels'

/** Rundenspiel aus der Datenbank → Spielkarte. Einsätze und eigene Tipps kommen mit Etappe 3. */
function toGameView(g: RoundGame): DemoGame {
  return {
    matchId: g.match_id,
    team: ourLabel(g),
    league: g.class_name ?? g.league_name,
    kickoff: g.kickoff_at,
    venue: g.venue?.name ?? 'Halle folgt',
    postSide: g.our_side,
    home: g.home_name,
    guest: g.guest_name,
    stakeHome: 0,
    stakeGuest: 0,
    tips: 0,
  }
}

export function Weekend() {
  const { data, loading, error } = useRounds()
  const [picking, setPicking] = useState<{ game: DemoGame; side: Side } | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  const rounds = data?.rounds ?? []
  const current = rounds[0]
  const later = rounds.slice(1)
  const gamesOf = (roundId: number) => (data?.games ?? []).filter((g) => g.round_id === roundId)
  const games = current ? gamesOf(current.id).map(toGameView) : []

  if (loading) return <p className="muted-line">Lade die Runde …</p>
  if (error) return <p className="muted-line">Die Runde konnte nicht geladen werden: {error}</p>

  return (
    <>
      {current ? (
        <RoundHeader
          label={`Runde ${current.round_no} · ${current.phase === 'upcoming' ? 'Tippen ab Montag' : 'Wochenende'}`}
          title={weekendTitle(current.weekend_start)}
          games={games}
        />
      ) : (
        <div className="glass note" style={{ marginTop: 12 }}>
          <Icon name="info" />
          <span>Gerade gibt es keine Runde. Die nächste erscheint, sobald am Wochenende Spiele angesetzt sind.</span>
        </div>
      )}

      {games.length > 0 && (
        <section className="section">
          <div className="section__head">
            <h2>Spiele</h2>
            <span>Tippe, wer gewinnt</span>
          </div>
          <div className="stack">
            {games.map((g) => (
              <GameCard key={g.matchId} game={g} onPick={(side) => setPicking({ game: g, side })} />
            ))}
          </div>
        </section>
      )}

      {later.length > 0 && (
        <section className="section">
          <div className="section__head">
            <h2>Kommende Wochenenden</h2>
            <span>Vorschau</span>
          </div>
          <div className="glass list">
            {later.map((r) => {
              const list = gamesOf(r.id)
              return (
                <div className="row" key={r.id}>
                  <span className="badge">
                    <Icon name="calendar" />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="row__title">{weekendTitle(r.weekend_start)}</div>
                    <div className="row__sub">
                      {list.map((g) => (g.our_side === 'both' ? ourLabel(g) : `${ourLabel(g)} ${opponentLabel(g)}`)).join(' · ')}
                    </div>
                  </div>
                  <span className="chip chip--plain">{list.length} Spiele</span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {picking && (
        <BetSheet
          game={picking.game}
          side={picking.side}
          balance={demoBalance}
          onClose={() => setPicking(null)}
          onConfirm={() => {
            setPicking(null)
            setToast('Tippen geht los, sobald Anmeldung und Coins fertig sind.')
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
