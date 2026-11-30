// Auto-Vorschlag für die Wochenrunden. Reine Logik ohne Datenbank, damit testbar (rounds.test.ts).

export interface Candidate {
  match_id: number
  weekend_start: string
  kickoff_at: string
  kickoff_time_set: boolean
  our_side: 'home' | 'guest' | 'both'
  liga_id: number
  ak: string
  home_team_id: number
  guest_team_id: number
}

export interface PickContext {
  /** Eigene Teams, die in den letzten Runden schon dran waren. */
  recentTeams: Set<number>
  /** Tabellenplatz je Liga und Team (falls vorhanden). */
  ranks: Map<number, Map<number, number>>
  /** Spiele, die nicht (wieder) gewählt werden dürfen. */
  excluded: Set<number>
  /** Schon gesetzte Spiele der Runde, für Abwechslung bei Altersklasse und Liga. */
  already: Candidate[]
  /** Zeitpunkt, ab dem Spiele nicht mehr gewählt werden (z. B. jetzt). */
  now: number
  random: () => number
}

/** Eigene Teams eines Spiels (bei Vereinsduellen beide). */
export function ourTeams(c: Candidate): number[] {
  if (c.our_side === 'both') return [c.home_team_id, c.guest_team_id]
  return [c.our_side === 'home' ? c.home_team_id : c.guest_team_id]
}

/** 0–2 Punkte: je näher die Tabellenplätze, desto spannender. */
export function closeness(c: Candidate, ranks: PickContext['ranks']): number {
  const table = ranks.get(c.liga_id)
  const a = table?.get(c.home_team_id)
  const b = table?.get(c.guest_team_id)
  if (!table || a == null || b == null) return 0.8 // unbekannt: neutral
  const size = Math.max(table.size, 2)
  return 2 * (1 - Math.abs(a - b) / (size - 1))
}

/** Grundpunkte eines Spiels ohne Rücksicht auf die anderen Spiele der Runde. */
export function baseScore(c: Candidate, ctx: Pick<PickContext, 'recentTeams' | 'ranks'>): number {
  let score = 0
  if (!ourTeams(c).some((t) => ctx.recentTeams.has(t))) score += 3 // Abwechslung über die Wochen
  score += closeness(c, ctx.ranks) // Spannung
  if (c.our_side !== 'guest') score += 1 // Heimspiel: man kann zuschauen
  if (c.our_side === 'both') score += 1 // Vereinsduell
  if (c.ak === 'Senioren') score += 0.5
  return score
}

/**
 * Wählt bis zu `n` Spiele für eine Runde.
 * Gierig: bestes Spiel nehmen, danach Abzüge für gleiche Altersklasse/Liga und gleiche Teams.
 */
export function pickGames(candidates: Candidate[], n: number, ctx: PickContext): Candidate[] {
  const pool = candidates.filter(
    (c) => c.kickoff_time_set && new Date(c.kickoff_at).getTime() > ctx.now && !ctx.excluded.has(c.match_id),
  )
  const jitter = new Map(pool.map((c) => [c.match_id, ctx.random() * 1.5]))
  const chosen: Candidate[] = []
  const inRound = () => [...ctx.already, ...chosen]

  while (chosen.length < n) {
    let best: Candidate | null = null
    let bestScore = -Infinity
    for (const c of pool) {
      if (chosen.includes(c)) continue
      const others = inRound()
      if (others.some((o) => ourTeams(o).some((t) => ourTeams(c).includes(t)))) continue // Team schon in der Runde
      let s = baseScore(c, ctx) + jitter.get(c.match_id)!
      if (others.some((o) => o.ak === c.ak)) s -= 2
      if (others.some((o) => o.liga_id === c.liga_id)) s -= 3
      if (s > bestScore) {
        best = c
        bestScore = s
      }
    }
    if (!best) break
    chosen.push(best)
  }
  return chosen
}

/** Montag 00:00 (Europe/Berlin) vor dem Wochenende, als Datum (yyyy-MM-dd). */
export function mondayBefore(weekendStart: string): string {
  const fri = new Date(`${weekendStart}T12:00:00Z`)
  return new Date(fri.getTime() - 4 * 86400_000).toISOString().slice(0, 10)
}
