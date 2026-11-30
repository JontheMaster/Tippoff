import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAuth } from '../lib/auth-context'
import { useInvites, useRounds, type Candidate, type Round, type RoundGame } from '../lib/data'
import { kickoff } from '../lib/format'
import { opponentLabel, ourLabel, weekendTitle } from '../lib/labels'
import { supabase } from '../lib/supabase'

type RpcResult = { ok?: boolean; needs_confirm?: boolean; bets?: number; coins?: number }

interface Chooser {
  round: Round
  replace?: RoundGame // gesetzt: Spiel tauschen, sonst: Spiel hinzufügen
}

export function Admin() {
  const { session, isAdmin, loading: authLoading } = useAuth()
  const { data, loading, error, reload } = useRounds()
  const [chooser, setChooser] = useState<Chooser | null>(null)
  const [confirm, setConfirm] = useState<{ text: string; run: () => Promise<void> } | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const taken = useMemo(() => new Set((data?.games ?? []).map((g) => g.match_id)), [data])
  const [inviteTick, setInviteTick] = useState(0)
  const invites = useInvites(isAdmin, inviteTick)
  const [uses, setUses] = useState(10)

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(t)
  }, [toast])

  if (authLoading) return <p className="muted-line">Einen Moment …</p>
  if (!session || !isAdmin) {
    return (
      <>
        <div className="page-title">
          <h1>Runden verwalten</h1>
          <p>{session ? 'Dein Konto hat noch keine Admin-Rechte.' : 'Dieser Bereich ist nur für Admins.'}</p>
        </div>
        {!session && (
          <Link to="/login" className="btn btn--ink btn--block" style={{ marginTop: 20 }}>
            <Icon name="login" /> Anmelden
          </Link>
        )}
      </>
    )
  }

  /** Führt eine Admin-Funktion aus, fragt bei betroffenen Tipps nach und lädt danach neu. */
  const call = async (fn: string, args: Record<string, unknown>, success: string) => {
    setBusy(true)
    const { data: res, error: err } = await supabase.rpc(fn, args)
    setBusy(false)
    if (err) return setToast(err.message)
    const r = res as RpcResult
    if (r?.needs_confirm) {
      setConfirm({
        text: `${r.bets} ${r.bets === 1 ? 'Tipp' : 'Tipps'} mit insgesamt ${r.coins} Coins ${r.bets === 1 ? 'wird' : 'werden'} erstattet.`,
        run: () => call(fn, { ...args, p_confirm: true }, success),
      })
      return
    }
    setConfirm(null)
    setChooser(null)
    setToast(success)
    reload()
  }

  const createInvite = async () => {
    setBusy(true)
    const { data: code, error: err } = await supabase.rpc('admin_create_invite', { p_uses: uses })
    setBusy(false)
    if (err) return setToast(err.message)
    setInviteTick((t) => t + 1)
    try {
      await navigator.clipboard.writeText(String(code))
      setToast(`Code ${code} erstellt und kopiert.`)
    } catch {
      setToast(`Code ${code} erstellt.`)
    }
  }

  const copyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setToast('Code kopiert.')
    } catch {
      setToast(code)
    }
  }

  const disableInvite = async (code: string) => {
    setBusy(true)
    const { error: err } = await supabase.rpc('admin_disable_invite', { p_code: code })
    setBusy(false)
    if (err) return setToast(err.message)
    setInviteTick((t) => t + 1)
    setToast('Code gesperrt.')
  }

  const rounds = data?.rounds ?? []
  const gamesOf = (id: number) => (data?.games ?? []).filter((g) => g.round_id === id)

  return (
    <>
      <div className="page-title">
        <Link to="/profil" className="back-link">
          <Icon name="arrow" style={{ transform: 'rotate(-135deg)' }} /> Profil
        </Link>
        <h1>Runden verwalten</h1>
        <p>Die App schlägt die Spiele vor. Hier kannst du sie bis zum Anwurf tauschen, neu würfeln oder entfernen.</p>
      </div>

      {loading && <p className="muted-line">Lade Runden …</p>}
      {error && <p className="muted-line">Runden konnten nicht geladen werden: {error}</p>}

      {rounds.map((round) => {
        const games = gamesOf(round.id)
        return (
          <section className="section" key={round.id}>
            <div className="section__head">
              <h2>{weekendTitle(round.weekend_start)}</h2>
              <span>
                Runde {round.round_no} · {round.phase === 'upcoming' ? 'öffnet Montag' : 'läuft'}
              </span>
            </div>
            <div className="glass list">
              {games.map((g) => {
                const { day, time } = kickoff(g.kickoff_at)
                return (
                  <div className="row" key={g.round_game_id}>
                    <span className="badge badge--ink team-badge">{g.our_side === 'both' ? '⇄' : ourLabel(g)}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="row__title">{g.our_side === 'both' ? ourLabel(g) : opponentLabel(g)}</div>
                      <div className="row__sub">
                        {day.split(',')[0]} {time} · {g.class_name ?? g.league_name}
                        {g.picked_by === 'admin' ? ' · von dir' : ''}
                      </div>
                    </div>
                    {g.kicked_off ? (
                      <span className="chip chip--plain">läuft</span>
                    ) : (
                      <div className="actions">
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={busy}
                          aria-label="Neu würfeln"
                          title="Neu würfeln"
                          onClick={() => call('admin_replace_game', { p_round_game_id: g.round_game_id }, 'Neues Spiel ausgewürfelt.')}
                        >
                          <Icon name="dice" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={busy}
                          aria-label="Spiel wählen"
                          title="Spiel wählen"
                          onClick={() => setChooser({ round, replace: g })}
                        >
                          <Icon name="swap" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--danger"
                          disabled={busy}
                          aria-label="Entfernen"
                          title="Entfernen"
                          onClick={() => call('admin_remove_game', { p_round_game_id: g.round_game_id }, 'Spiel entfernt.')}
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })}
              {games.length < 5 && (
                <button type="button" className="row row--link add-row" disabled={busy} onClick={() => setChooser({ round })}>
                  <span className="badge">
                    <Icon name="plus" />
                  </span>
                  <span className="row__title">Spiel hinzufügen</span>
                  <span />
                </button>
              )}
            </div>
          </section>
        )
      })}

      <section className="section">
        <div className="section__head">
          <h2>Einladungscodes</h2>
          <span>{(invites.data ?? []).filter((i) => i.uses_left > 0).length} aktiv</span>
        </div>
        <div className="glass list">
          <div className="row">
            <span className="badge badge--ink">
              <Icon name="plus" />
            </span>
            <label className="row__title invite-uses">
              Neuer Code für
              <input
                type="number"
                min={1}
                max={100}
                value={uses}
                onChange={(e) => setUses(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                aria-label="Anzahl Personen"
              />
              Personen
            </label>
            <button type="button" className="btn btn--ink btn--sm" disabled={busy} onClick={createInvite}>
              Erstellen
            </button>
          </div>
          {(invites.data ?? []).map((i) => (
            <div className="row" key={i.code}>
              <span className="badge">
                <Icon name="ticket" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title mono">{i.code}</div>
                <div className="row__sub">{i.uses_left > 0 ? `noch ${i.uses_left}× einlösbar` : 'aufgebraucht oder gesperrt'}</div>
              </div>
              <div className="actions">
                <button type="button" className="icon-btn" aria-label="Kopieren" title="Kopieren" onClick={() => copyInvite(i.code)}>
                  <Icon name="share" />
                </button>
                {i.uses_left > 0 && (
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    aria-label="Sperren"
                    title="Sperren"
                    disabled={busy}
                    onClick={() => disableInvite(i.code)}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {chooser && (
        <ChooserSheet
          chooser={chooser}
          taken={taken}
          busy={busy}
          onClose={() => setChooser(null)}
          onPick={(matchId) =>
            chooser.replace
              ? call('admin_replace_game', { p_round_game_id: chooser.replace.round_game_id, p_match_id: matchId }, matchId ? 'Spiel getauscht.' : 'Neues Spiel ausgewürfelt.')
              : call('admin_add_game', { p_round_id: chooser.round.id, p_match_id: matchId }, 'Spiel hinzugefügt.')
          }
        />
      )}

      {confirm && (
        <div className="sheet-backdrop" onClick={() => setConfirm(null)}>
          <div className="sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet__grip" />
            <h3 id="confirm-title">Wirklich ändern?</h3>
            <p className="sheet__sub" style={{ fontSize: 15, marginTop: 8 }}>
              {confirm.text} Die Betroffenen sehen einen Hinweis bei ihren Tipps.
            </p>
            <div className="confirm-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setConfirm(null)}>
                Abbrechen
              </button>
              <button type="button" className="btn btn--ink" disabled={busy} onClick={() => confirm.run()}>
                Ja, ändern
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
    </>
  )
}

function ChooserSheet({
  chooser,
  taken,
  busy,
  onClose,
  onPick,
}: {
  chooser: Chooser
  taken: Set<number>
  busy: boolean
  onClose: () => void
  onPick: (matchId: number | null) => void
}) {
  const [list, setList] = useState<Candidate[] | null>(null)

  useEffect(() => {
    supabase
      .from('weekend_candidates')
      .select('*')
      .eq('weekend_start', chooser.round.weekend_start)
      .eq('kickoff_time_set', true)
      .gt('kickoff_at', new Date().toISOString())
      .order('kickoff_at')
      .returns<Candidate[]>()
      .then(({ data }) => setList((data ?? []).filter((c) => !taken.has(c.match_id))))
  }, [chooser, taken])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet sheet--scroll" role="dialog" aria-modal="true" aria-labelledby="chooser-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__grip" />
        <h3 id="chooser-title">{chooser.replace ? 'Spiel tauschen' : 'Spiel hinzufügen'}</h3>
        <p className="sheet__sub">
          {weekendTitle(chooser.round.weekend_start)}
          {chooser.replace ? ` · ersetzt ${ourLabel(chooser.replace)} ${chooser.replace.our_side === 'both' ? '' : opponentLabel(chooser.replace)}` : ''}
        </p>
        <div className="glass list" style={{ marginTop: 16 }}>
          <button type="button" className="row row--link add-row" disabled={busy} onClick={() => onPick(null)}>
            <span className="badge badge--ink">
              <Icon name="dice" />
            </span>
            <span className="row__title">Zufälliges Spiel</span>
            <span />
          </button>
          {list === null && <p className="muted-line">Lade Spiele …</p>}
          {list?.length === 0 && <p className="muted-line">Keine weiteren Spiele an diesem Wochenende.</p>}
          {list?.map((c) => {
            const { day, time } = kickoff(c.kickoff_at)
            return (
              <button type="button" key={c.match_id} className="row row--link add-row" disabled={busy} onClick={() => onPick(c.match_id)}>
                <span className="badge team-badge">{c.our_side === 'both' ? '⇄' : ourLabel(c)}</span>
                <span style={{ minWidth: 0, textAlign: 'left' }}>
                  <span className="row__title" style={{ display: 'block' }}>
                    {c.our_side === 'both' ? ourLabel(c) : opponentLabel(c)}
                  </span>
                  <span className="row__sub" style={{ display: 'block' }}>
                    {day.split(',')[0]} {time} · {c.class_name ?? c.league_name}
                  </span>
                </span>
                <span />
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
