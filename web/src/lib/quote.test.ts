import { previewPayout, quote } from './quote'

const round = (n: number) => Math.round(n * 100) / 100

describe('Pool-Quote mit Startpolster (S = 100)', () => {
  it('liefert die Beispiele aus README und Plan', () => {
    expect(round(quote(0, 0))).toBe(2)
    expect(round(quote(400, 100))).toBe(1.4)
    expect(round(quote(100, 400))).toBe(3.5)
    expect(round(quote(500, 0))).toBe(1.17)
    expect(round(quote(0, 500))).toBe(7)
    expect(round(quote(1400, 600))).toBe(1.47)
    expect(round(quote(600, 1400))).toBe(3.14)
  })

  it('zahlt Gewinnern immer mehr als den Einsatz', () => {
    for (const [side, other] of [[0, 0], [5000, 0], [100, 9000]]) {
      expect(quote(side, other)).toBeGreaterThan(1)
    }
  })

  it('rechnet den eigenen Einsatz in die Vorschau ein', () => {
    // 180 auf Gast + eigene 100, 420 auf Heim → (700 + 200) / (280 + 100)
    expect(previewPayout(100, 180, 420)).toEqual({ quote: 900 / 380, payout: 236 })
  })
})
