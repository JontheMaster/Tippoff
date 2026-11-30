// Anzeigeformat einer Spielkarte plus Beispieldaten für Seiten, die noch keine echten Daten haben
// (Tipps, Rangliste, Coins kommen mit Etappe 3).

export type Side = 'home' | 'guest'

export interface DemoGame {
  matchId: number
  team: string // Kurzname unseres Teams, z. B. „Herren 1“
  league: string
  kickoff: string // ISO mit Zeitzone
  venue: string
  postSide: Side | 'both' // 'both' = Vereinsduell
  home: string
  guest: string
  stakeHome: number
  stakeGuest: number
  tips: number
  myBet?: { side: Side; stake: number }
}

export const demoRound = {
  label: 'Runde 14',
  range: '4.–6. Dez',
  title: '4.–6. Dezember',
  games: [
    {
      matchId: 2869801,
      team: 'Herren 1',
      league: 'Bezirksoberliga',
      kickoff: '2026-12-05T11:00:00+01:00',
      venue: 'Paul-Moor-Schule',
      postSide: 'home',
      home: 'Post SV Nürnberg',
      guest: 'ESV Flügelrad Nürnberg',
      stakeHome: 420,
      stakeGuest: 180,
      tips: 5,
      myBet: { side: 'home', stake: 100 },
    },
    {
      matchId: 2870344,
      team: 'U16m1',
      league: 'Bezirksliga U16',
      kickoff: '2026-12-05T14:30:00+01:00',
      venue: 'Halle Herzogenaurach',
      postSide: 'guest',
      home: 'TS Herzogenaurach',
      guest: 'Post SV Nürnberg',
      stakeHome: 150,
      stakeGuest: 250,
      tips: 4,
    },
    {
      matchId: 2871102,
      team: 'Damen 1',
      league: 'Bezirksliga Damen',
      kickoff: '2026-12-06T16:00:00+01:00',
      venue: 'Paul-Moor-Schule',
      postSide: 'home',
      home: 'Post SV Nürnberg',
      guest: 'TSV Altenfurt',
      stakeHome: 0,
      stakeGuest: 0,
      tips: 0,
    },
  ] satisfies DemoGame[],
}

export const demoUpcoming = [
  { range: '11.–13. Dez', games: ['Herren 2 · vs. SG Erlangen', 'U18m1 · bei TV Schwabach', 'U14w1 · vs. BC Fürth'] },
  { range: '18.–20. Dez', games: ['Damen 1 · bei DJK Eibach', 'U16m2 · vs. TSV Wendelstein'] },
]

export const demoBalance = 1000

export const demoLeaderboard = [
  { nick: 'Lena', coins: 1460, week: 310 },
  { nick: 'Coach K', coins: 1215, week: 120 },
  { nick: 'Du', coins: 1000, week: 0, me: true },
  { nick: 'Mo', coins: 940, week: -60 },
  { nick: 'Fritzi', coins: 705, week: -200 },
]

export const demoHistory = [
  { title: 'Herren 1 vs. TV Röthenbach', sub: '100 auf Post SV · Quote 1,62', result: 62, status: 'won' as const },
  { title: 'U18m1 bei SpVgg Ansbach', sub: '50 auf Post SV · Quote 2,40', result: -50, status: 'lost' as const },
  { title: 'Damen 1 vs. TSV 1846 Nürnberg', sub: 'Spiel abgesagt · erstattet', result: 0, status: 'refunded' as const },
]
