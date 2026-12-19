export type Cents = number & { readonly __unit: 'cents' }
export type Rate = number & { readonly __unit: 'rate' }
export type Weight = number & { readonly __unit: 'weight' }
export type Pair<T> = [T, T]
export const both = <T>(f: (i: 0 | 1) => T): Pair<T> => [f(0), f(1)]
export function cents(n: number): Cents {
  if (!Number.isSafeInteger(n)) throw new RangeError('Amount is outside the supported range.')
  return n as Cents
}
export const sum = (...values: number[]) => cents(values.reduce((a, b) => cents(a + b), 0))
export const rate = (percent: number) => (percent / 100) as Rate
export const weight = (part: number, total: number) => (total ? part / total : 0) as Weight
export const pct = (fraction: number) => (fraction * 100).toFixed(1) + '%'
export function parseMoney(text: string) {
  const match = /^((?:\d{1,3}(?:,\d{3})+|\d+))(?:\.(\d{0,2}))?$/.exec(text.trim())
  if (!match) return null
  const n = Number(match[1].replaceAll(',', '') + (match[2] || '').padEnd(2, '0'))
  return Number.isSafeInteger(n) ? cents(n) : null
}
export function dollars(n: number) {
  const digits = Math.abs(cents(n)).toString().padStart(3, '0')
  return digits.slice(0, -2) + '.' + digits.slice(-2)
}
export function usd(n?: number | null) {
  if (n == null) return '—'
  return (n < 0 ? '−' : '') + '$' + dollars(n).replace(/\B(?=(\d{3})+\.)/g, ',')
}
export const signed = (n: number) => (n > 0 ? '+' : '') + usd(n)
export function round(n: number) {
  const value = Math.abs(n)
  const base = Math.floor(value)
  return cents(
    Math.sign(n) * (base + Number(value - base >= 0.5 - Math.min(1e-7, Number.EPSILON * value))),
  )
}
// Integer ratios keep the half-cent boundary exact even when the product exceeds 2^53.
export function ratio(amount: number, numerator: number, denominator: number) {
  if (denominator <= 0) throw new RangeError('A positive split basis is required.')
  const product = BigInt(Math.abs(amount)) * BigInt(numerator)
  const d = BigInt(denominator)
  return cents(Math.sign(amount) * Number((product * 2n + d) / (2n * d)))
}
export function divide(total: number, a: number, b: number): Pair<Cents> {
  const first = ratio(total, a, sum(a, b))
  return [first, cents(total - first)]
}
export const monthly = (annual: number) => ratio(annual, 1, 12)
export const funding = (annual: number) => cents(Math.ceil(annual / 12))
