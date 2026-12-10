const coinsFmt = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 })
const quoteFmt = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const dayFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Berlin' })
const timeFmt = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' })

export const coins = (n: number) => coinsFmt.format(n)
export const fmtQuote = (q: number) => quoteFmt.format(q)
/** Vereinsnamen dezent kürzen: „Post SV Nürnberg 2“ → „Post SV 2“, „TB 1888 Erlangen e. V.“ → „TB 1888 Erlangen“. */
export const teamLabel = (name: string) =>
  name
    .replace(/^Post SV Nürnberg/, 'Post SV')
    .replace(/\s+e\.\s?V\.?$/i, '')

export const signed = (n: number) => (n > 0 ? `+${coinsFmt.format(n)}` : coinsFmt.format(n))

export function kickoff(iso: string) {
  const d = new Date(iso)
  return { day: dayFmt.format(d).replace('.,', ','), time: timeFmt.format(d) }
}
