import { both, cents, divide, rate, round, sum } from './money'
import type { Pair } from './money'
import type { Plan } from './model'
import type { Budget } from './budget'
import { split } from './budget'
export type Funder = 'a' | 'b' | 'proportional'
export function duration(months: number) {
  return (
    [months >= 12 ? Math.floor(months / 12) + 'y' : '', months % 12 ? (months % 12) + 'm' : '']
      .filter(Boolean)
      .join(' ') || '0m'
  )
}
const tolerance = 0.0001
export function factor(n: number, horizon: number, annualRate: number) {
  const log = Math.log1p(annualRate) / 12
  return log === 0 ? n : (Math.expm1(log * n) / Math.expm1(log)) * Math.exp(log * (horizon - n))
}
export function minimum(
  gap: number,
  months: Pair<number>,
  savings: Pair<number>,
  horizon: number,
  growth: number,
) {
  if (gap <= tolerance) return both(() => cents(0))
  if (!months.some(Boolean)) return null
  const eligible = both((i) => (months[i] ? savings[i] : 0))
  const parts = sum(...eligible) ? eligible : both((i) => Number(months[i] > 0))
  const factors = both((i) => factor(months[i], horizon, growth))
  const average = (parts[0] * factors[0] + parts[1] * factors[1]) / sum(...parts)
  let total = cents(Math.ceil(gap / average))
  for (;;) {
    const required = divide(total, ...parts)
    if (required[0] * factors[0] + required[1] * factors[1] + tolerance >= gap) return required
    total = sum(total, 1)
  }
}
export function project(p: Plan, b: Budget, extra = 0, funder: Funder = 'proportional') {
  const { spendCents, withdrawal, inflation, growth } = p.retirement
  const partners = p.partners
  if (
    !spendCents ||
    !withdrawal ||
    withdrawal > 4 ||
    withdrawal <= 0 ||
    inflation == null ||
    inflation <= -100 ||
    growth == null ||
    growth <= -100 ||
    partners.some((v) => v.age == null || v.retire == null || v.retire < v.age)
  )
    return null
  const retire = both((i) => (partners[i].retire! - partners[i].age!) * 12)
  const H = Math.max(...retire)
  const rateNew = rate(growth)
  const today = (spendCents * 12) / rate(withdrawal)
  const T = today * (1 + rate(inflation)) ** (H / 12)
  const goal = { today: round(today), future: round(T), horizon: H }
  if (b.status !== 'Covered' || p.balances.some((v) => v.amountCents == null))
    return { ...goal, base: null }
  const existing = (m: number) =>
    p.balances.reduce((v, a) => v + a.amountCents! * (1 + rate(a.growth ?? growth)) ** (m / 12), 0)
  const final = existing(H)
  const gap = Math.max(0, T - final)
  const { savings } = b
  function deposits(amount: Pair<number>, months: Pair<number>, m: number) {
    return (
      amount[0] * factor(Math.min(m, months[0]), m, rateNew) +
      amount[1] * factor(Math.min(m, months[1]), m, rateNew)
    )
  }
  const baseline = final + deposits(savings, retire, H)
  const base = {
    assets: round(baseline),
    surplus: round(baseline - T),
    funded: baseline / T,
    gap: round(gap),
  }
  if (partners.some((v) => v.stop == null || v.stop < v.age! || v.stop > v.retire!))
    return { ...goal, base: { ...base, coast: null } }
  const months = both((i) => (partners[i].stop! - partners[i].age!) * 12)
  const last = Math.max(...months)
  const required = minimum(gap, months, savings, H, rateNew)
  const assigned = split(extra, funder, b.basis)
  const withExtra = both((i) => sum(savings[i], assigned[i]))
  const remaining = both((i) => sum(b.slosh[i], -assigned[i]))
  const growthToEnd = (m: number) => (1 + rateNew) ** ((H - m) / 12)
  // Only the new deposits compound at the common rate. Existing holdings
  // keep their own returns, even after both partners have stopped saving.
  const threshold = (m: number) => existing(m) + (T - final) / growthToEnd(m)
  const path = Array.from({ length: H + 1 }, (_, m) => {
    const held = existing(m)
    const values = both((i) => deposits(i ? withExtra : savings, retire, m))
    return {
      m,
      need: round(Math.max(0, threshold(m))),
      balances: both((i) => round(held + values[i])),
      eligible: both((i) => final + values[i] * growthToEnd(m) + tolerance >= T),
    }
  })
  const scenarios = both((i) => {
    const contributions = i ? withExtra : savings
    const atStop = existing(last) + deposits(contributions, months, last)
    const atRetirement = final + deposits(contributions, months, H)
    const crossing = path.findIndex((row) => row.eligible[i])
    return {
      crossing,
      monthly: sum(...contributions),
      atStop: round(atStop),
      difference: round(atStop - Math.max(0, threshold(last))),
      atRetirement: round(atRetirement),
      miss: round(Math.max(0, T - final - deposits(contributions, retire, H))),
    }
  })
  return {
    ...goal,
    base: { ...base, coast: { required, months, last, assigned, remaining, path, scenarios } },
  }
}
export type Projection = NonNullable<ReturnType<typeof project>>
