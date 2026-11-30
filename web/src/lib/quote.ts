/**
 * Pool-Quote mit Startpolster.
 * Das „Haus“ legt virtuell `seed` Coins auf jede Seite, damit die Quote auch bei
 * wenigen Tippern über 1 bleibt.
 *
 *   Quote(X) = (Einsätze gesamt + 2·seed) / (Einsätze auf X + seed)
 *
 * Achtung: Verbindlich rechnet später nur die Datenbank (View `pool_quotes`).
 * Diese Funktion dient der Vorschau im Wett-Sheet.
 */
export const DEFAULT_SEED = 100

export function quote(stakeSide: number, stakeOther: number, seed = DEFAULT_SEED): number {
  return (stakeSide + stakeOther + 2 * seed) / (stakeSide + seed)
}

/** Quote und Auszahlung, wenn man selbst `stake` Coins auf die Seite legt. */
export function previewPayout(stake: number, stakeSide: number, stakeOther: number, seed = DEFAULT_SEED) {
  const q = quote(stakeSide + stake, stakeOther, seed)
  return { quote: q, payout: Math.floor(stake * q) }
}
