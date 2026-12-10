import { opponentLabel, ourLabel, weekendTitle } from './labels'

const pairing = (our_side: 'home' | 'guest' | 'both') => ({
  our_side,
  home_name: 'Post SV Nürnberg 2',
  home_short: 'Herren 2',
  guest_name: our_side === 'both' ? 'Post SV Nürnberg 3' : 'TB 1888 Erlangen',
  guest_short: our_side === 'both' ? 'Herren 3' : null,
})

describe('Anzeige-Helfer', () => {
  it('benennt unser Team und den Gegner', () => {
    expect(ourLabel(pairing('home'))).toBe('Herren 2')
    expect(opponentLabel(pairing('home'))).toBe('vs. TB 1888 Erlangen')
    expect(opponentLabel({ ...pairing('guest'), guest_short: 'Herren 2', home_name: 'TV Lauf', home_short: null })).toBe('bei TV Lauf')
    expect(ourLabel(pairing('both'))).toBe('Herren 2 vs. Herren 3')
    expect(opponentLabel(pairing('both'))).toBe('Vereinsduell')
  })

  it('formatiert Wochenenden, auch über Monatsgrenzen', () => {
    expect(weekendTitle('2026-12-04')).toBe('4.–6. Dezember')
    expect(weekendTitle('2027-01-29')).toBe('29.–31. Januar')
    expect(weekendTitle('2027-02-26')).toBe('26.–28. Februar')
    expect(weekendTitle('2027-04-30')).toBe('30. April–2. Mai')
  })
})

describe('teamLabel', () => {
  it('kürzt Post SV und entfernt den e.V.-Zusatz', async () => {
    const { teamLabel } = await import('./format')
    expect(teamLabel('Post SV Nürnberg 2')).toBe('Post SV 2')
    expect(teamLabel('Post SV Nürnberg e.V.')).toBe('Post SV')
    expect(teamLabel('TB 1888 Erlangen e. V.')).toBe('TB 1888 Erlangen')
    expect(teamLabel('DJK Nürnberg-Eibach')).toBe('DJK Nürnberg-Eibach')
  })
})
