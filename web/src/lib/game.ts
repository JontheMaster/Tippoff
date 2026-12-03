// Anzeigeformat einer Spielkarte (Startseite, Wett-Sheet, Rundenkopf).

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
}
