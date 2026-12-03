import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useAuth } from '../lib/auth-context'
import { useInvites, useMissingResults, useRounds, useSettings, type Candidate, type Round, type RoundGame, type Settings } from '../lib/data'
import { kickoff, teamLabel } from '../lib/format'
import { opponentLabel, ourLabel, weekendTitle } from '../lib/labels'
import { supabase } from '../lib/supabase'
import { useToast } from '../lib/useToast'
import { useSheetSwipe } from '../lib/useSheetSwipe'

type RpcResult = { ok?: boolean; needs_confirm?: boolean; bets?: number; coins?: number }

interface Chooser {
  round: Round
  replace?: RoundGame // gesetzt: Spiel tauschen, sonst: Spiel hinzufügen
}

interface Confirm {
  title: string
  text: string
  action: string
  run: () => Promise<void>
}

/** Ein angepfiffenes Rundenspiel, für das der Admin ein Ergebnis einträgt oder das er annulliert. */
type Played = Pick<RoundGame, 'round_game_id' | 'match_id' | 'our_side' | 'home_name' | 'home_short' | 'guest_name' | 'guest_short'> & {
  result_home?: number | null
  result_guest?: number | null
  settled?: boolean
}

const gameLabel = (g: Played) => (g.our_side === 'both' ? ourLabel(g) : `${ourLabel(g)} ${opponentLabel(g)}`)
const played = (g: RoundGame): Played => ({ ...g, settled: g.settled_result != null && g.settled_result !== 'void' })

export function Admin() {
  const { session, isAdmin, loading: authLoading } = useAuth()
  const { data, loading, error, reload } = useRounds()
  const [chooser, setChooser] = useState<Chooser | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [resultFor, setResultFor] = useState<Played | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useToast()
  const taken = useMemo(() => new Set((data?.games ?? []).map((g) => g.match_id)), [data])
  const [inviteTick, setInviteTick] = useState(0)
  const invites = useInvites(isAdmin, inviteTick)
  const [uses, setUses] = useState(10)
  const [resultTick, setResultTick] = useState(0)
  const missing = useMissingResults(isAdmin, resultTick)
  const [settingsTick, setSettingsTick] = useState(0)
  const settings = useSettings(settingsTick)
  const closeConfirm = useCallback(() => setConfirm(null), [])
  const confirmSwipe = useSheetSwipe(closeConfirm)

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
        title: 'Wirklich ändern?',
        text: `${r.bets} ${r.bets === 1 ? 'Tipp' : 'Tipps'} mit insgesamt ${r.coins} Coins ${r.bets === 1 ? 'wird' : 'werden'} erstattet. Die Betroffenen sehen einen Hinweis bei ihren Tipps.`,
        action: 'Ja, ändern',
        run: () => call(fn, { ...args, p_confirm: true }, success),
      })
      return
    }
    setConfirm(null)
    setChooser(null)
    setResultFor(null)
    setToast(success)
    reload()
    setResultTick((t) => t + 1)
  }

  const askVoid = (g: Played) =>
    setConfirm({
      title: 'Spiel annullieren?',
      text: `Alle Tipps auf ${gameLabel(g)} werden erstattet${g.settled ? ', schon ausgezahlte Gewinne zurückgebucht' : ''}. Ein späteres Ergebnis ändert daran nichts mehr.`,
      action: 'Ja, annullieren',
      run: () => call('admin_void_game', { p_round_game_id: g.round_game_id }, 'Spiel annulliert, Tipps erstattet.'),
    })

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
        <h1>Admin-Bereich</h1>
        <p>Die App schlägt die Spiele vor. Du kannst sie bis zum Anwurf tauschen, neu würfeln oder entfernen und danach Ergebnisse nachtragen.</p>
      </div>

      <section className="section">
        <div className="section__head">
          <h2>Ergebnisse fehlen</h2>
          <span>{missing.data?.length ? `${missing.data.length} offen` : ''}</span>
        </div>
        {missing.loading && !missing.data && <p className="muted-line">Lade …</p>}
        <div className="glass list" hidden={!missing.data && !missing.error}>
          {missing.error && <p className="muted-line">Konnte nicht geladen werden: {missing.error}</p>}
          {missing.data?.length === 0 && (
            <div className="row">
              <span className="badge">
                <Icon name="check" />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className="row__title">Alles abgerechnet</div>
                <div className="row__sub" style={{ whiteSpace: 'normal' }}>
                  Fehlt 2 Stunden nach dem Anwurf ein Ergebnis aus TeamSL, taucht das Spiel hier auf.
                </div>
              </div>
              <span />
            </div>
          )}
          {missing.data?.map((m) => {
            const { day, time } = kickoff(m.kickoff_at)
            return (
              <div className="row" key={m.round_game_id}>
                <span className="badge badge--ink team-badge">{m.our_side === 'both' ? '⇄' : ourLabel(m)}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="row__title">{m.our_side === 'both' ? ourLabel(m) : opponentLabel(m)}</div>
                  <div className="row__sub">
                    {day.split(',')[0]} {time} · {m.open_bets} {m.open_bets === 1 ? 'Tipp' : 'Tipps'} offen
                  </div>
                </div>
                <div className="actions">
                  <button type="button" className="btn btn--ink btn--sm" disabled={busy} onClick={() => setResultFor(m)}>
                    Ergebnis
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn--danger"
                    disabled={busy}
                    aria-label="Annullieren"
                    title="Annullieren"
                    onClick={() => askVoid(m)}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </section>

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
                        {g.result_home != null && g.result_guest != null ? ` · ${g.result_home}:${g.result_guest}` : ''}
                        {g.status === 'cancelled' ? ' · abgesagt' : ''}
                        {g.picked_by === 'admin' ? ' · von dir' : ''}
                      </div>
                    </div>
                    {g.admin_void ? (
                      <span className="chip chip--plain">annulliert</span>
                    ) : g.kicked_off ? (
                      <div className="actions">
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={busy}
                          aria-label={g.result_home != null ? 'Ergebnis korrigieren' : 'Ergebnis eintragen'}
                          title={g.result_home != null ? 'Ergebnis korrigieren' : 'Ergebnis eintragen'}
                          onClick={() => setResultFor(played(g))}
                        >
                          <Icon name="check" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--danger"
                          disabled={busy}
                          aria-label="Annullieren"
                          title="Annullieren"
                          onClick={() => askVoid(played(g))}
                        >
                          <Icon name="close" />
                        </button>
                      </div>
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

      <section className="section">
        <div className="section__head">
          <h2>Einstellungen</h2>
          {settings.data?.mail_from ? <span>E-Mail aktiv</span> : <span>ohne E-Mail</span>}
        </div>
        {settings.error && <p className="muted-line">Einstellungen konnten nicht geladen werden: {settings.error}</p>}
        {settings.data && (
          <SettingsForm
            key={JSON.stringify(settings.data)}
            settings={settings.data}
            onSaved={() => {
              setSettingsTick((t) => t + 1)
              setToast('Einstellungen gespeichert.')
            }}
            onError={setToast}
          />
        )}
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

      {resultFor && (
        <ResultSheet
          game={resultFor}
          busy={busy}
          onClose={() => setResultFor(null)}
          onSave={(home, guest) =>
            call('admin_set_result', { p_match_id: resultFor.match_id, p_home: home, p_guest: guest }, 'Ergebnis gespeichert, Tipps abgerechnet.')
          }
        />
      )}

      {confirm && (
        <div className="sheet-backdrop" onClick={() => setConfirm(null)}>
          <div ref={confirmSwipe} className="sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet__grip" />
            <h3 id="confirm-title">{confirm.title}</h3>
            <p className="sheet__sub" style={{ fontSize: 15, marginTop: 8 }}>
              {confirm.text}
            </p>
            <div className="confirm-actions">
              <button type="button" className="btn btn--ghost" onClick={() => setConfirm(null)}>
                Abbrechen
              </button>
              <button type="button" className="btn btn--ink" disabled={busy} onClick={() => confirm.run()}>
                {confirm.action}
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
  const swipe = useSheetSwipe(onClose)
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
      <div ref={swipe} className="sheet sheet--scroll" role="dialog" aria-modal="true" aria-labelledby="chooser-title" onClick={(e) => e.stopPropagation()}>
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

function ResultSheet({
  game,
  busy,
  onClose,
  onSave,
}: {
  game: Played
  busy: boolean
  onClose: () => void
  onSave: (home: number, guest: number) => void
}) {
  const swipe = useSheetSwipe(onClose)
  const [home, setHome] = useState(game.result_home?.toString() ?? '')
  const [guest, setGuest] = useState(game.result_guest?.toString() ?? '')
  const h = Number(home)
  const g = Number(guest)
  const filled = home.trim() !== '' && guest.trim() !== ''
  const inRange = (n: number) => Number.isInteger(n) && n >= 0 && n <= 300
  const draw = filled && h === g
  const valid = filled && inRange(h) && inRange(g) && !draw
  const correcting = game.result_home != null && game.result_guest != null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (valid) onSave(h, g)
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={swipe} className="sheet" role="dialog" aria-modal="true" aria-labelledby="result-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__grip" />
        <h3 id="result-title">{correcting ? 'Ergebnis korrigieren' : 'Ergebnis eintragen'}</h3>
        <p className="sheet__sub">{gameLabel(game)} · die Tipps werden sofort abgerechnet.</p>
        <form className="stack-form" onSubmit={submit} noValidate>
          <div className="score-inputs">
            <label className="field">
              {game.home_short ?? teamLabel(game.home_name)}
              <input inputMode="numeric" pattern="[0-9]*" value={home} onChange={(e) => setHome(e.target.value.replace(/\D/g, ''))} autoFocus />
            </label>
            <span>:</span>
            <label className="field">
              {game.guest_short ?? teamLabel(game.guest_name)}
              <input inputMode="numeric" pattern="[0-9]*" value={guest} onChange={(e) => setGuest(e.target.value.replace(/\D/g, ''))} />
            </label>
          </div>
          {draw && (
            <p className="form__error" role="alert">
              Im Basketball gibt es kein Unentschieden.
            </p>
          )}
          <p className="sheet__sub" style={{ marginTop: 0 }}>
            Kommt später ein offizielles Ergebnis aus TeamSL, ersetzt es deine Eingabe und es wird neu abgerechnet.
          </p>
          <div className="confirm-actions" style={{ marginTop: 4 }}>
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Abbrechen
            </button>
            <button type="submit" className="btn btn--ink" disabled={busy || !valid}>
              Speichern
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

type NumberKey = 'games_per_round' | 'house_seed' | 'start_coins' | 'weekly_coins' | 'floor_coins' | 'min_stake' | 'reminder_hour'

const SETTING_FIELDS: { key: NumberKey; label: string; hint: string; min: number; max: number }[] = [
  { key: 'games_per_round', label: 'Spiele pro Runde', hint: 'für neue Runden, 1 bis 5', min: 1, max: 5 },
  { key: 'house_seed', label: 'Startpolster S', hint: 'Coins je Seite, gilt sofort', min: 0, max: 100000 },
  { key: 'start_coins', label: 'Start-Coins', hint: 'für neue Mitspieler', min: 0, max: 1000000 },
  { key: 'weekly_coins', label: 'Wochen-Coins', hint: 'jeden Montag dazu', min: 0, max: 100000 },
  { key: 'floor_coins', label: 'Auffüllen auf', hint: 'wer montags darunter ist', min: 0, max: 100000 },
  { key: 'min_stake', label: 'Mindesteinsatz', hint: 'Coins pro Tipp', min: 1, max: 100000 },
  { key: 'reminder_hour', label: 'Erinnerung um', hint: 'volle Stunde, donnerstags', min: 0, max: 23 },
]

function SettingsForm({ settings, onSaved, onError }: { settings: Settings; onSaved: () => void; onError: (msg: string) => void }) {
  const [values, setValues] = useState<Record<NumberKey, string>>(
    () => Object.fromEntries(SETTING_FIELDS.map((f) => [f.key, String(settings[f.key])])) as Record<NumberKey, string>,
  )
  const [mailFrom, setMailFrom] = useState(settings.mail_from ?? '')
  const [busy, setBusy] = useState(false)

  const invalid = SETTING_FIELDS.filter((f) => {
    const n = Number(values[f.key])
    return values[f.key].trim() === '' || !Number.isInteger(n) || n < f.min || n > f.max
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (invalid.length) return onError(`Bitte prüfen: ${invalid.map((f) => f.label).join(', ')}`)
    setBusy(true)
    const args: Record<string, unknown> = Object.fromEntries(SETTING_FIELDS.map((f) => [`p_${f.key}`, Number(values[f.key])]))
    args.p_mail_from = mailFrom.trim()
    const { error } = await supabase.rpc('admin_update_settings', args)
    setBusy(false)
    if (error) return onError(error.message)
    onSaved()
  }

  return (
    <form className="glass form" style={{ marginTop: 0 }} onSubmit={submit} noValidate>
      <div className="form__grid">
        {SETTING_FIELDS.map((f) => (
          <label className="field" key={f.key}>
            {f.label}
            <input
              inputMode="numeric"
              pattern="[0-9]*"
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value.replace(/\D/g, '') }))}
              aria-invalid={invalid.some((x) => x.key === f.key)}
            />
            <small>{f.hint}</small>
          </label>
        ))}
      </div>
      <label className="field">
        Absender für E-Mails
        <input
          type="text"
          value={mailFrom}
          onChange={(e) => setMailFrom(e.target.value)}
          placeholder="Tippoff <tippoff@deine-domain.de>"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <small>Erst eintragen, wenn die Domain bei Resend bestätigt ist. Leer lassen heißt: keine E-Mails.</small>
      </label>
      <button type="submit" className="btn btn--ink btn--block" disabled={busy}>
        Speichern
      </button>
    </form>
  )
}
