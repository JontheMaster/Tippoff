import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BetSheet } from '../components/BetSheet'
import { FormSheet } from '../components/Form'
import { GameCard } from '../components/GameCard'
import { PushPrompt } from '../components/PushPrompt'
import { Icon } from '../components/Icon'
import { RoundHeader } from '../components/RoundHeader'
import { useAuth } from '../lib/auth-context'
import { useMatchForms, useRoundDetails, useRounds, useSettings, type BetRow, type Pool, type PublicBetRow, type RoundGame } from '../lib/data'
import type { GameView, Side } from '../lib/game'
import { opponentLabel, ourLabel, weekendTitle } from '../lib/labels'
import { DEFAULT_SEED } from '../lib/quote'
import { supabase } from '../lib/supabase'

function toGameView(g: RoundGame, pool?: Pool, mine?: BetRow, everyone: PublicBetRow[] = []): GameView {
  return {
    matchId: g.match_id,
    roundGameId: g.round_game_id,
    team: ourLabel(g),
    league: g.class_name ?? g.league_name,
    kickoff: g.kickoff_at,
    venue: g.venue?.name ?? 'Halle folgt',
    postSide: g.our_side,
    home: g.home_name,
    guest: g.guest_name,
    stakeHome: pool?.stake_home ?? 0,
    stakeGuest: pool?.stake_guest ?? 0,
    tips: pool?.tips ?? 0,
    myBet: mine ? { side: mine.side, stake: mine.stake } : undefined,
    locked: g.kicked_off || g.status !== 'scheduled',
    result: g.result_home != null && g.result_guest != null ? `${g.result_home}:${g.result_guest}` : undefined,
    cancelled: g.status === 'cancelled',
    voided: g.admin_void,
    publicBets: everyone.filter((b) => b.round_game_id === g.round_game_id),
  }
}

export function Weekend() {
  const { session, profile, balance, refresh } = useAuth()
  const { data, loading, error } = useRounds()
  const settings = useSettings()
  const seed = settings.data?.house_seed ?? DEFAULT_SEED
  const minStake = settings.data?.min_stake ?? 10
  const [tick, setTick] = useState(0)
  const [picking, setPicking] = useState<{ game: GameView; side: Side } | null>(null)
  const [busy, setBusy] = useState(false)
  const [betError, setBetError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const rounds = data?.rounds ?? []
  const current = rounds[0]
  const later = rounds.slice(1)
  const gamesOf = (roundId: number) => (data?.games ?? []).filter((g) => g.round_id === roundId)
  const currentGames = current ? gamesOf(current.id) : []
  const lockedIds = useMemo(
    () => currentGames.filter((g) => g.kicked_off).map((g) => g.round_game_id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, current?.id],
  )
  const details = useRoundDetails(current?.id, profile ? session?.user.id : undefined, lockedIds, tick)
  const forms = useMatchForms(currentGames.map((g) => g.match_id))
  const [formFor, setFormFor] = useState<number | null>(null) // round_game_id

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  if (loading) return <p className="muted-line">Lade die Runde …</p>
  if (error) return <p className="muted-line">Die Runde konnte nicht geladen werden: {error}</p>

  const games = currentGames.map((g) => ({
    ...toGameView(
      g,
      details.data?.pools.find((p) => p.round_game_id === g.round_game_id),
      details.data?.mine.find((b) => b.round_game_id === g.round_game_id),
      details.data?.everyone,
    ),
    form: forms.data?.[String(g.match_id)],
  }))
  const formGame = games.find((g) => g.roundGameId === formFor)

  const pick = (game: GameView, side: Side) => {
    if (!session) return setToast('Melde dich an, um zu tippen.')
    if (!profile) return setToast('Lege zuerst dein Profil an.')
    if (current?.phase === 'upcoming') return setToast('Getippt werden kann ab Montag der Spielwoche.')
    setBetError(null)
    setPicking({ game, side })
  }

  const afterChange = async (message: string) => {
    setPicking(null)
    setToast(message)
    setTick((t) => t + 1)
    await refresh()
  }

  const confirm = async (stake: number) => {
    if (!picking) return
    setBusy(true)
    setBetError(null)
    const { error: err } = await supabase.rpc('place_bet', {
      p_round_game_id: picking.game.roundGameId,
      p_side: picking.side,
      p_stake: stake,
    })
    setBusy(false)
    if (err) return setBetError(err.message)
    await afterChange(picking.game.myBet ? 'Tipp geändert.' : 'Tipp abgegeben. Viel Glück!')
  }

  const cancelBet = async () => {
    if (!picking) return
    setBusy(true)
    const { error: err } = await supabase.rpc('cancel_bet', { p_round_game_id: picking.game.roundGameId })
    setBusy(false)
    if (err) return setBetError(err.message)
    await afterChange('Tipp zurückgezogen, Coins sind wieder da.')
  }

  return (
    <>
      <PushPrompt />
      {current ? (
        <RoundHeader
          label={`Runde ${current.round_no} · ${current.phase === 'upcoming' ? 'Tippen ab Montag' : 'Wochenende'}`}
          title={weekendTitle(current.weekend_start)}
          games={games}
        />
      ) : (
        <div className="glass note" style={{ marginTop: 16 }}>
          <Icon name="info" />
          <span>Gerade gibt es keine Runde. Die nächste erscheint, sobald am Wochenende Spiele angesetzt sind.</span>
        </div>
      )}

      {!session && (
        <Link to="/login" className="glass note note--link" style={{ marginTop: 12 }}>
          <Icon name="login" />
          <span>
            <b>Mitmachen:</b> Melde dich an, um mit Coins zu tippen.
          </span>
        </Link>
      )}
      {session && !profile && (
        <Link to="/willkommen" className="glass note note--link" style={{ marginTop: 12 }}>
          <Icon name="ticket" />
          <span>
            <b>Fast geschafft:</b> Löse deinen Einladungscode ein und wähle einen Spitznamen.
          </span>
        </Link>
      )}

      {games.length > 0 && (
        <section className="section">
          <div className="section__head">
            <h2>Spiele</h2>
            <span>Tippe, wer gewinnt</span>
          </div>
          <div className="stack">
            {games.map((g) => (
              <GameCard key={g.roundGameId} game={g} seed={seed} onPick={(side) => pick(g, side)} onForm={() => setFormFor(g.roundGameId)} />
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
          available={(balance ?? 0) + (picking.game.myBet?.stake ?? 0)}
          minStake={minStake}
          seed={seed}
          busy={busy}
          error={betError}
          onClose={() => setPicking(null)}
          onConfirm={confirm}
          onCancelBet={picking.game.myBet ? cancelBet : undefined}
        />
      )}
      {formGame && <FormSheet game={formGame} onClose={() => setFormFor(null)} />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}
