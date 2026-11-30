// Tests für den Auto-Vorschlag. Ausführen in web/: npm test
import { baseScore, closeness, mondayBefore, ourTeams, pickGames, type Candidate, type PickContext } from './rounds.ts'

const NOW = Date.parse('2026-11-30T12:00:00Z')

let nextId = 1
function cand(over: Partial<Candidate> = {}): Candidate {
  const id = nextId++
  return {
    match_id: id,
    weekend_start: '2026-12-04',
    kickoff_at: '2026-12-05T14:00:00Z',
    kickoff_time_set: true,
    our_side: 'home',
    liga_id: 100 + id,
    ak: 'U16',
    home_team_id: 1000 + id,
    guest_team_id: 2000 + id,
    ...over,
  }
}

function ctx(over: Partial<PickContext> = {}): PickContext {
  return {
    recentTeams: new Set(),
    ranks: new Map(),
    excluded: new Set(),
    already: [],
    now: NOW,
    random: () => 0,
    ...over,
  }
}

describe('ourTeams', () => {
  it('liefert das eigene Team bzw. beide bei Vereinsduellen', () => {
    expect(ourTeams(cand({ our_side: 'home', home_team_id: 1, guest_team_id: 2 }))).toEqual([1])
    expect(ourTeams(cand({ our_side: 'guest', home_team_id: 1, guest_team_id: 2 }))).toEqual([2])
    expect(ourTeams(cand({ our_side: 'both', home_team_id: 1, guest_team_id: 2 }))).toEqual([1, 2])
  })
})

describe('Bewertung', () => {
  it('findet nah beieinander liegende Tabellenplätze spannender', () => {
    const table = new Map([
      [1, 1],
      [2, 2],
      [3, 10],
    ])
    const ranks = new Map([[7, table]])
    const close = cand({ liga_id: 7, home_team_id: 1, guest_team_id: 2 })
    const far = cand({ liga_id: 7, home_team_id: 1, guest_team_id: 3 })
    expect(closeness(close, ranks)).toBeGreaterThan(closeness(far, ranks))
    expect(closeness(cand(), ranks)).toBe(0.8) // ohne Tabelle neutral
  })

  it('bevorzugt Teams, die zuletzt nicht dran waren, und Heimspiele', () => {
    const fresh = cand({ our_side: 'home' })
    const recent = cand({ our_side: 'home' })
    const away = cand({ our_side: 'guest' })
    const c = { recentTeams: new Set(ourTeams(recent)), ranks: new Map() }
    expect(baseScore(fresh, c)).toBeGreaterThan(baseScore(recent, c))
    expect(baseScore(fresh, c)).toBeGreaterThan(baseScore(away, c))
  })
})

describe('pickGames', () => {
  it('wählt höchstens n Spiele', () => {
    const list = [cand(), cand(), cand(), cand(), cand()]
    expect(pickGames(list, 3, ctx())).toHaveLength(3)
    expect(pickGames(list.slice(0, 2), 3, ctx())).toHaveLength(2)
  })

  it('lässt begonnene, ausgeschlossene und Spiele ohne Uhrzeit weg', () => {
    const past = cand({ kickoff_at: '2026-11-29T14:00:00Z' })
    const noTime = cand({ kickoff_time_set: false })
    const excluded = cand()
    const ok = cand()
    const out = pickGames([past, noTime, excluded, ok], 3, ctx({ excluded: new Set([excluded.match_id]) }))
    expect(out.map((c) => c.match_id)).toEqual([ok.match_id])
  })

  it('nimmt kein Team doppelt und streut Altersklassen', () => {
    const a1 = cand({ ak: 'U16', home_team_id: 1 })
    const a2 = cand({ ak: 'U16', home_team_id: 1 }) // gleiches Team (z. B. Pokal + Liga)
    const b = cand({ ak: 'U16' })
    const c = cand({ ak: 'Senioren', our_side: 'guest' })
    const out = pickGames([a1, a2, b, c], 2, ctx())
    const ids = out.map((x) => x.match_id)
    expect(ids).not.toEqual(expect.arrayContaining([a1.match_id, a2.match_id]))
    expect(new Set(out.map((x) => x.ak)).size).toBe(2) // U16 und Senioren statt zweimal U16
  })

  it('berücksichtigt Spiele, die schon in der Runde sind', () => {
    const inRound = cand({ ak: 'U14', home_team_id: 5 })
    const sameTeam = cand({ ak: 'U18', home_team_id: 5 })
    const other = cand({ ak: 'U18' })
    const out = pickGames([sameTeam, other], 1, ctx({ already: [inRound] }))
    expect(out.map((x) => x.match_id)).toEqual([other.match_id])
  })

  it('nutzt den Zufall nur als Feinschliff', () => {
    const strong = cand({ our_side: 'both', ak: 'Senioren' })
    const weak = cand({ our_side: 'guest' })
    let i = 0
    const random = () => [0, 0.99][i++ % 2] // schwaches Spiel bekommt maximalen Zufall
    expect(pickGames([strong, weak], 1, ctx({ random }))[0].match_id).toBe(strong.match_id)
  })
})

describe('mondayBefore', () => {
  it('liefert den Montag vor dem Freitag', () => {
    expect(mondayBefore('2026-12-04')).toBe('2026-11-30')
    expect(mondayBefore('2027-01-01')).toBe('2026-12-28')
  })
})
