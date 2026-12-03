import type { Settings } from '../lib/data'
import { coins, fmtQuote } from '../lib/format'
import { DEFAULT_SEED, quote } from '../lib/quote'
import { useSheetSwipe } from '../lib/useSheetSwipe'

/** Beispiele: Einsätze auf A und B, dazu deine 100 Coins auf A (schon in A enthalten). */
const EXAMPLES: { label: string; a: number; b: number }[] = [
  { label: 'Noch keine Tipps', a: 0, b: 0 },
  { label: 'Du setzt 100 auf A', a: 100, b: 0 },
  { label: '… jemand setzt 100 auf B', a: 100, b: 100 },
  { label: '… noch 200 mehr auf B', a: 100, b: 300 },
  { label: '… jemand setzt 100 auf A', a: 200, b: 300 },
]

/** Spielregeln: wie Quote, Topf und Auszahlung zusammenhängen. Werte kommen aus den Einstellungen. */
export function RulesSheet({ settings, onClose }: { settings: Settings | null; onClose: () => void }) {
  const swipe = useSheetSwipe(onClose)
  const s = settings?.house_seed ?? DEFAULT_SEED
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={swipe} className="sheet sheet--scroll" role="dialog" aria-modal="true" aria-labelledby="rules-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet__grip" />
        <h3 id="rules-title">So funktioniert die Quote</h3>
        <p className="sheet__sub">Topf, Quote und Auszahlung in einer Minute erklärt.</p>

        <section className="rules-block">
          <h4>Ein Topf pro Spiel</h4>
          <p>
            Alle Einsätze auf ein Spiel landen in einem Topf. Wer auf das richtige Team getippt hat, teilt sich den Topf, je nachdem, wie viel er
            gesetzt hat. Die Quote sagt dir, wie viel du pro gesetztem Coin zurückbekommst.
          </p>
          <div className="rules-formula">
            Quote = (Topf + 2 × S) ÷ (Einsätze auf dein Team + S)
          </div>
          <p>
            <b>S = {coins(s)} Coins</b> ist das Startpolster: Das „Haus“ legt virtuell {coins(s)} Coins auf jede Seite. Ohne Tipps steht es deshalb
            50:50, und beide Quoten sind <b>{fmtQuote(quote(0, 0, s))}</b>. Das Polster sorgt dafür, dass ein Gewinner immer mehr zurückbekommt, als
            er gesetzt hat, auch wenn alle dasselbe tippen.
          </p>
        </section>

        <section className="rules-block">
          <h4>Was die Quote bewegt</h4>
          <p>
            Je mehr Coins auf dem <b>anderen</b> Team liegen, desto höher ist deine Quote. Je mehr auf <b>deinem</b> Team liegen, auch deine
            eigenen, desto niedriger ist sie.
          </p>
          <div className="rules-table" role="table" aria-label="Beispiele mit 100 Coins auf Team A">
            <div className="rules-table__row rules-table__head" role="row">
              <span role="columnheader">Lage</span>
              <span role="columnheader">Quote A</span>
              <span role="columnheader">Deine 100 bringen</span>
            </div>
            {EXAMPLES.map((e) => {
              const q = quote(e.a, e.b, s)
              const mine = e.a >= 100
              return (
                <div className="rules-table__row" role="row" key={e.label}>
                  <span role="cell">
                    {e.label}
                    <small>
                      A {coins(e.a)} · B {coins(e.b)}
                    </small>
                  </span>
                  <span role="cell" className="num">
                    {fmtQuote(q)}
                  </span>
                  <span role="cell" className="num">
                    {mine ? coins(Math.floor(100 * q)) : '–'}
                  </span>
                </div>
              )
            })}
          </div>
        </section>

        <section className="rules-block">
          <h4>Auszahlung</h4>
          <ul className="rules-list">
            <li>
              <b>Gewinn = Einsatz × Quote</b>, abgerundet. Liegst du daneben, ist der Einsatz weg.
            </li>
            <li>
              Die Quote auf der Karte ist der aktuelle Stand. <b>Endgültig ist sie zum Anwurf</b>, bis dahin ändert sie sich mit jedem neuen Tipp.
            </li>
            <li>Bis zum Anwurf kannst du deinen Tipp ändern oder zurückziehen. Wer auf wen gesetzt hat, sehen alle erst ab dem Anwurf.</li>
            <li>Wird ein Spiel abgesagt oder annulliert, bekommst du deinen Einsatz zurück.</li>
          </ul>
        </section>

        {settings && (
          <section className="rules-block">
            <h4>Coins</h4>
            <p>
              Zum Start gibt es {coins(settings.start_coins)} Coins, jeden Montag {coins(settings.weekly_coins)} dazu. Wer montags unter{' '}
              {coins(settings.floor_coins)} liegt, wird auf {coins(settings.floor_coins)} aufgefüllt. Mindesteinsatz pro Tipp:{' '}
              {coins(settings.min_stake)} Coins. Coins sind reines Spielgeld und lassen sich weder kaufen noch eintauschen.
            </p>
          </section>
        )}

        <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: 20 }} onClick={onClose}>
          Verstanden
        </button>
      </div>
    </div>
  )
}
