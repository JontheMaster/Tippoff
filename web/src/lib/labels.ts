import type { Candidate } from './data'
import { teamLabel } from './format'

/** Gruppiert nach Wochenende (Freitag als Schlüssel), Reihenfolge bleibt erhalten. */
export function byWeekend(rows: Candidate[]) {
  const groups = new Map<string, Candidate[]>()
  for (const r of rows) groups.set(r.weekend_start, [...(groups.get(r.weekend_start) ?? []), r])
  return [...groups.entries()].map(([start, games]) => ({ start, games }))
}

// ------------------------------------------------------------------ Anzeige-Helfer

type Pairing = Pick<Candidate, 'our_side' | 'home_name' | 'home_short' | 'guest_name' | 'guest_short'>

/** Kurzname unseres Teams, bei Vereinsduellen beide. */
export function ourLabel(g: Pairing): string {
  if (g.our_side === 'both') return `${g.home_short} vs. ${g.guest_short}`
  return (g.our_side === 'home' ? g.home_short : g.guest_short) ?? 'Team'
}

/** „vs. Gegner“ (Heim), „bei Gegner“ (Auswärts) oder „Vereinsduell“. */
export function opponentLabel(g: Pairing): string {
  if (g.our_side === 'both') return 'Vereinsduell'
  return g.our_side === 'home' ? `vs. ${teamLabel(g.guest_name)}` : `bei ${teamLabel(g.home_name)}`
}

const rangeFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' })

/** „4.–6. Dezember“ aus dem Freitag des Wochenendes (über Monatsgrenzen: „30. Januar–1. Februar“). */
export function weekendTitle(fridayIso: string) {
  const fri = new Date(`${fridayIso}T12:00:00Z`)
  const sun = new Date(fri.getTime() + 2 * 86400_000)
  const sameMonth = fri.getUTCMonth() === sun.getUTCMonth()
  return sameMonth ? `${fri.getUTCDate()}.–${rangeFmt.format(sun)}` : `${rangeFmt.format(fri)}–${rangeFmt.format(sun)}`
}
