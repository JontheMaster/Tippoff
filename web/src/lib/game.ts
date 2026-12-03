// Anzeigeformat einer Spielkarte (Startseite, Wett-Sheet, Rundenkopf).
import type { FormGame, MatchForm } from './data'

export type Side = 'home' | 'guest'

export interface PublicBet {
  nickname: string
  side: Side
  stake: number
  is_me: boolean
}

export interface GameView {
  matchId: number
  roundGameId: number
  team: string // Kurzname unseres Teams, z. B. „Herren 1“
  league: string
  kickoff: string // ISO
  venue: string
  postSide: Side | 'both' // 'both' = Vereinsduell
  home: string
  guest: string
  stakeHome: number
  stakeGuest: number
  tips: number
  myBet?: { side: Side; stake: number }
  /** Anwurf vorbei: keine Tipps mehr, fremde Tipps sichtbar */
  locked: boolean
  result?: string // „74:66“, sobald eingetragen
  cancelled?: boolean
  /** vom Admin annulliert, alle Tipps erstattet */
  voided?: boolean
  publicBets?: PublicBet[]
  /** Formkurve beider Teams (letzte Ligaspiele, Tabellenplatz, direkter Vergleich) */
  form?: MatchForm
}

/** 20:0-Wertung: Spiel fand nicht statt, zählt aber als Sieg bzw. Niederlage. */
export const isForfeit = (g: Pick<FormGame, 'for' | 'against'>) =>
  (g.for === 20 && g.against === 0) || (g.for === 0 && g.against === 20)

/** „28.11.“ aus „2026-11-28“ */
export const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`
