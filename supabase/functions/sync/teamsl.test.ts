// Tests für die reine Sync-Logik. Ausführen in web/: npm test
// (Vitest mit globals: describe/it/expect sind ohne Import verfügbar.)
import {
  berlinToIso,
  genderOf,
  isCupLiga,
  leagueResultRows,
  matchRow,
  normalize,
  parseResult,
  pool,
  shortName,
  teamNumber,
  unwrap,
  venueFrom,
  type RawMatch,
} from './teamsl.ts'

const CLUB = 1476
const CLUB_NAME = 'Post SV Nürnberg'

function liga(over: Partial<RawMatch['ligaData']> = {}) {
  return {
    ligaId: 100,
    liganame: 'MFR Bezirksoberliga Herren',
    akName: 'Senioren',
    geschlecht: 'männlich',
    skName: 'Bezirksoberliga',
    ...over,
  }
}

function match(over: Partial<RawMatch> = {}): RawMatch {
  return {
    matchId: 1,
    kickoffDate: '2026-12-05',
    kickoffTime: '11:00',
    homeTeam: { teamPermanentId: 10, teamname: 'Post SV Nürnberg', clubId: CLUB },
    guestTeam: { teamPermanentId: 20, teamname: 'ESV Flügelrad Nürnberg 1', clubId: 1727 },
    ligaData: liga(),
    result: null,
    ...over,
  }
}

describe('berlinToIso', () => {
  it('rechnet Winterzeit (UTC+1) um', () => {
    expect(berlinToIso('2026-12-05', '11:00')).toBe('2026-12-05T10:00:00.000Z')
  })
  it('rechnet Sommerzeit (UTC+2) um', () => {
    expect(berlinToIso('2026-07-04', '11:00')).toBe('2026-07-04T09:00:00.000Z')
  })
  it('kommt mit Mitternacht klar', () => {
    expect(berlinToIso('2027-01-01', '00:00')).toBe('2026-12-31T23:00:00.000Z')
  })
  it('stimmt am Tag der Zeitumstellung', () => {
    expect(berlinToIso('2026-10-25', '15:00')).toBe('2026-10-25T14:00:00.000Z')
    expect(berlinToIso('2026-03-29', '15:00')).toBe('2026-03-29T13:00:00.000Z')
  })
})

describe('Kurznamen', () => {
  it('liest Nummer und (w) aus dem Teamnamen', () => {
    expect(teamNumber('Post SV Nürnberg', CLUB_NAME)).toEqual({ n: 1, w: false })
    expect(teamNumber('Post SV Nürnberg 3', CLUB_NAME)).toEqual({ n: 3, w: false })
    expect(teamNumber('Post SV Nürnberg 4 (w)', CLUB_NAME)).toEqual({ n: 4, w: true })
  })
  it('folgt der Vereinsregel', () => {
    expect(shortName('Post SV Nürnberg 2', CLUB_NAME, 'U16', 'm')).toBe('U16m2')
    expect(shortName('Post SV Nürnberg 2', CLUB_NAME, 'U14', 'w')).toBe('U14w2')
    expect(shortName('Post SV Nürnberg 4 (w)', CLUB_NAME, 'U14', 'm')).toBe('U14m4 (w)')
    expect(shortName('Post SV Nürnberg 3', CLUB_NAME, 'U12', 'mix')).toBe('U12m3')
    expect(shortName('Post SV Nürnberg', CLUB_NAME, 'Senioren', 'm')).toBe('Herren 1')
    expect(shortName('Post SV Nürnberg 2', CLUB_NAME, 'Senioren', 'w')).toBe('Damen 2')
  })
})

describe('Hilfsfunktionen', () => {
  it('erkennt Geschlecht und Pokalligen', () => {
    expect(genderOf('männlich')).toBe('m')
    expect(genderOf('weiblich')).toBe('w')
    expect(genderOf('mix')).toBe('mix')
    expect(isCupLiga({ liganame: 'MFR Bezirkspokal Herren', skName: 'Bezirkspokal' })).toBe(true)
    expect(isCupLiga({ liganame: 'MFR Bezirksliga Herren', skName: 'Bezirksliga' })).toBe(false)
  })
  it('liest Ergebnisse', () => {
    expect(parseResult('74:66')).toEqual([74, 66])
    expect(parseResult(null)).toBeNull()
    expect(parseResult('20:0 V')).toBeNull()
  })
  it('prüft die TeamSL-Antworthülle', () => {
    expect(unwrap({ status: '0', data: { a: 1 } })).toEqual({ a: 1 })
    expect(() => unwrap({ status: '-1', message: 'kaputt' })).toThrow(/kaputt/)
  })
  it('übernimmt nur Hallendaten, keine Personen', () => {
    expect(venueFrom({ id: 106899, bezeichnung: 'Paul-Moor-Schule', strasse: 'Schafhofstr. 27', plz: '90411', ort: 'Nürnberg' })).toEqual({
      id: 106899,
      name: 'Paul-Moor-Schule',
      street: 'Schafhofstr. 27',
      zip: '90411',
      city: 'Nürnberg',
    })
    expect(venueFrom(null)).toBeNull()
  })
  it('begrenzt gleichzeitige Abfragen', async () => {
    let running = 0
    let peak = 0
    const out = await pool([1, 2, 3, 4, 5, 6, 7, 8], 3, async (n) => {
      running++
      peak = Math.max(peak, running)
      await new Promise((r) => setTimeout(r, 5))
      running--
      return n * 2
    })
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14, 16])
    expect(peak).toBeLessThanOrEqual(3)
  })
})

describe('matchRow', () => {
  it('setzt Seite, Status und Ergebnis', () => {
    const r = matchRow(match({ result: '74:66', ergebnisbestaetigt: true }), CLUB)
    expect(r).toMatchObject({
      our_side: 'home',
      eligible: true,
      status: 'finished',
      result_home: 74,
      result_guest: 66,
      result_confirmed: true,
      kickoff_at: '2026-12-05T10:00:00.000Z',
      kickoff_time_set: true,
    })
  })
  it('erkennt Vereinsduelle', () => {
    const r = matchRow(match({ guestTeam: { teamPermanentId: 11, teamname: 'Post SV Nürnberg 2', clubId: CLUB } }), CLUB)
    expect(r.our_side).toBe('both')
  })
  it('wertet Verzicht und Absage als ausgefallen', () => {
    expect(matchRow(match({ verzicht: true }), CLUB)).toMatchObject({ status: 'cancelled', cancelled_reason: 'verzicht' })
    expect(
      matchRow(match({ guestTeam: { teamPermanentId: 20, teamname: 'X', clubId: 1, verzicht: true } }), CLUB),
    ).toMatchObject({ status: 'cancelled', cancelled_reason: 'verzicht' })
    expect(matchRow(match({ abgesagt: true }), CLUB)).toMatchObject({ status: 'cancelled', cancelled_reason: 'abgesagt' })
  })
  it('markiert fehlende Uhrzeit und Minis', () => {
    expect(matchRow(match({ kickoffTime: '00:00' }), CLUB).kickoff_time_set).toBe(false)
    expect(matchRow(match({ ligaData: liga({ akName: 'U12' }) }), CLUB).eligible).toBe(false)
    expect(matchRow(match({ ligaData: liga({ akName: 'U14' }) }), CLUB).eligible).toBe(true)
  })
})

describe('normalize', () => {
  it('entdoppelt Spiele und wählt die Hauptliga ohne Pokal', () => {
    const liga1 = liga({ ligaId: 1, liganame: 'MFR Bezirksliga Damen', geschlecht: 'weiblich', skName: 'Bezirksliga' })
    const pokal = liga({ ligaId: 2, liganame: 'MFR Bezirkspokal Damen', geschlecht: 'weiblich', skName: 'Bezirkspokal' })
    const our = { teamPermanentId: 10, teamname: 'Post SV Nürnberg 2', clubId: CLUB }
    const opp = (id: number) => ({ teamPermanentId: id, teamname: `Gegner ${id}`, clubId: 999 })
    const raw: RawMatch[] = [
      match({ matchId: 1, homeTeam: our, guestTeam: opp(20), ligaData: liga1 }),
      match({ matchId: 1, homeTeam: our, guestTeam: opp(20), ligaData: liga1 }), // doppelt
      match({ matchId: 2, homeTeam: opp(21), guestTeam: our, ligaData: pokal }),
      match({ matchId: 3, homeTeam: opp(22), guestTeam: our, ligaData: pokal }),
    ]
    const out = normalize(raw, { [CLUB]: CLUB_NAME })
    expect(out.matches).toHaveLength(3)
    expect(out.leagues).toHaveLength(2)
    const team = out.teams.find((t) => t.team_permanent_id === 10)!
    expect(team).toMatchObject({ is_ours: true, main_liga_id: 1, short_name: 'Damen 2' })
    expect(out.teams.find((t) => t.team_permanent_id === 20)).toMatchObject({ is_ours: false, short_name: null })
  })

  it('zählt Teams einer zweiten Vereinsnummer als eigene und benennt WNBL-Teams nach der Liga', () => {
    const DBB_CLUB = 5007
    const wnbl = liga({ ligaId: 3, liganame: 'WNBL Relegation Süd', akName: 'U18', geschlecht: 'weiblich', skName: 'Jugend-Bundesliga' })
    const u18w = liga({ ligaId: 4, liganame: 'MFR U18w Bezirksoberliga', akName: 'U18', geschlecht: 'weiblich', skName: 'Bezirksoberliga' })
    const wnblTeam = { teamPermanentId: 316256, teamname: 'Post SV Nürnberg e.V.', clubId: DBB_CLUB }
    const u18Team = { teamPermanentId: 11, teamname: 'Post SV Nürnberg', clubId: CLUB }
    const opp = (id: number) => ({ teamPermanentId: id, teamname: `Gegner ${id}`, clubId: 999 })
    const out = normalize(
      [
        match({ matchId: 10, homeTeam: wnblTeam, guestTeam: opp(30), ligaData: wnbl }),
        match({ matchId: 11, homeTeam: opp(31), guestTeam: u18Team, ligaData: u18w }),
      ],
      { [CLUB]: CLUB_NAME, [DBB_CLUB]: 'Post SV Nürnberg' },
    )
    expect(out.teams.find((t) => t.team_permanent_id === 316256)).toMatchObject({ is_ours: true, short_name: 'WNBL' })
    expect(out.teams.find((t) => t.team_permanent_id === 11)).toMatchObject({ is_ours: true, short_name: 'U18w1' })
    expect(out.matches.find((m) => m.match_id === 10)).toMatchObject({ our_side: 'home', eligible: true })
    expect(out.matches.find((m) => m.match_id === 11)).toMatchObject({ our_side: 'guest', eligible: true })
  })
})

describe('leagueResultRows', () => {
  const a = { teamPermanentId: 10, teamname: 'Post SV Nürnberg 6', clubId: CLUB }
  const b = { teamPermanentId: 20, teamname: 'DJK Nürnberg-Eibach', clubId: 999 }
  it('übernimmt gespielte Spiele mit Ergebnis', () => {
    const rows = leagueResultRows(56175, [match({ matchId: 7, kickoffDate: '2026-11-28', homeTeam: a, guestTeam: b, result: '65:60' })])
    expect(rows).toEqual([
      {
        match_id: 7,
        liga_id: 56175,
        kickoff_date: '2026-11-28',
        home_team_id: 10,
        home_name: 'Post SV Nürnberg 6',
        guest_team_id: 20,
        guest_name: 'DJK Nürnberg-Eibach',
        result_home: 65,
        result_guest: 60,
      },
    ])
  })
  it('lässt offene, unentschiedene, abgesagte und kampflose Spiele weg und entdoppelt', () => {
    const rows = leagueResultRows(1, [
      match({ matchId: 1, homeTeam: a, guestTeam: b, result: null }),
      match({ matchId: 2, homeTeam: a, guestTeam: b, result: '0:0' }),
      match({ matchId: 3, homeTeam: a, guestTeam: b, result: '50:40', abgesagt: true }),
      match({ matchId: 4, homeTeam: a, guestTeam: { ...b, verzicht: true }, result: '20:0' }),
      match({ matchId: 5, homeTeam: a, guestTeam: b, result: '70:71' }),
      match({ matchId: 5, homeTeam: a, guestTeam: b, result: '70:71' }),
    ])
    expect(rows.map((r) => r.match_id)).toEqual([5])
  })
})
