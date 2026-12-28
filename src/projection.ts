import { both, cents, divide, monthly, rate, round, sum } from './money'
import type { Cents, Pair } from './money'
import type { Balance, Plan } from './model'
import type { Budget } from './budget'
import { split } from './budget'
import { contributionTargets, incomes } from './pay'
export type Funder = 'a' | 'b' | 'proportional'
export type Max401k = Pair<{ target: 'match' | 'limit'; type: 'traditional' | 'roth' } | null>
export const retirementAccessMonths = 59.5 * 12
export type BridgeOptions = { until?: 'a' | 'b'; cash?: boolean }

function simulate401k(plan: Plan, b: Budget, choices: Max401k, retire: Pair<number>) {
  const deferrals = both((i) => {
    const { gross, match, traditional, roth } = b.pay[i]
    const current = sum(traditional, roth)
    const targets = contributionTargets(plan.partners[i], gross)
    const { limit, maxMatch, matchTarget } = targets
    const room = retire[i] ? Math.max(0, limit - current) : 0
    const matchRoom = room && match < maxMatch ? matchTarget - current : 0
    const choice = choices[i]
    const added = choice ? (choice.target === 'match' ? matchRoom : room) : 0
    return { ...targets, current, room, matchRoom, choice: added ? choice : null, added }
  })
  // Recalculate both paychecks together for joint filers, keeping expense shares fixed.
  const partners = both((i) => {
    const { choice, added } = deferrals[i]
    const person = plan.partners[i]
    if (!choice) return person
    const { type } = choice
    const amountCents = sum(b.pay[i][type], added)
    return { ...person, [type]: { method: 'annual', amountCents, percent: null } }
  })
  const pay = deferrals.some((d) => d.added) ? incomes({ ...plan, partners }) : b.pay
  return both((i) => ({
    ...deferrals[i],
    match: pay[i].match,
    monthlyAdded: monthly(deferrals[i].added),
    monthlyMatchAdded: monthly(pay[i].match - b.pay[i].match),
    cashChange: sum(pay[i].cash, -b.cash[i]),
  }))
}

// Settle against the portfolio total so each displayed breakdown reconciles to
// the cent. If the other part is empty, the whole amount belongs to this part.
function portion(total: Cents, value: number, other: number) {
  return other > 0 ? cents(Math.min(total, round(value))) : total
}

function accountBalances(ages: Record<Balance['owner'], number>) {
  const values = { brokerage: 0, taxAdvantaged: 0, hsa: 0, unknown: 0 }
  const reserved = { taxAdvantaged: 0, hsa: 0 }
  function add(type: Balance['accountType'], owner: Balance['owner'], value: number) {
    values[type ?? 'unknown'] += value
    if (
      (type === 'taxAdvantaged' && ages[owner] < retirementAccessMonths) ||
      (type === 'hsa' && ages[owner] < 65 * 12)
    )
      reserved[type] += value
  }
  function settle(total: Cents) {
    const unknown = round(values.unknown)
    const classified = sum(total, -unknown)
    const brokerage = portion(classified, values.brokerage, values.taxAdvantaged + values.hsa)
    const deferred = sum(classified, -brokerage)
    const hsa = portion(deferred, values.hsa, values.taxAdvantaged)
    const taxAdvantaged = sum(deferred, -hsa)
    const held = sum(
      portion(taxAdvantaged, reserved.taxAdvantaged, values.taxAdvantaged - reserved.taxAdvantaged),
      portion(hsa, reserved.hsa, values.hsa - reserved.hsa),
    )
    return {
      total,
      brokerage,
      taxAdvantaged,
      hsa,
      unknown,
      reserved: held,
      available: sum(classified, -held),
    }
  }
  return { add, settle }
}

export function duration(months: number) {
  return (
    [months >= 12 ? Math.floor(months / 12) + 'y' : '', months % 12 ? (months % 12) + 'm' : '']
      .filter(Boolean)
      .join(' ') || '0m'
  )
}
export const ages = (plan: Plan, m: number) =>
  plan.partners.map((v) => duration(v.age! * 12 + m)).join(' / ')
export const nominal = (m: number) => (m === 0 ? 'today' : 'in ' + duration(m))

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

// Expenses are paid at the start of each month, including the first month
// without wages. Work backwards to price them at the retirement date.
function bridgeCost(months: number, spending: number, inflation: number, growth: number) {
  const ratio = ((1 + inflation) / (1 + growth)) ** (1 / 12)
  let required = 0
  for (let i = 0; i < months; i++) required = spending + required * ratio
  return required
}

// Find the smallest whole-cent increase that funds this fixed date. The
// household split can round a cent to a partner who has already retired.
function monthlyGap(gap: number, increase: (amount: number) => number) {
  if (gap <= tolerance) return cents(0)
  let low = 0,
    high = 1
  while (increase(high) + tolerance < gap) {
    if (high === Number.MAX_SAFE_INTEGER) return null
    high = Math.min(Number.MAX_SAFE_INTEGER, high * 2)
  }
  while (low + 1 < high) {
    const mid = low + Math.floor((high - low) / 2)
    if (increase(mid) + tolerance >= gap) high = mid
    else low = mid
  }
  return cents(high)
}

export function project(
  p: Plan,
  b: Budget,
  extra = 0,
  funder: Funder = 'proportional',
  max401k: Max401k = [null, null],
  bridge: BridgeOptions = {},
) {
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
  const inflationRate = rate(inflation)
  const monthlyRate = rate(withdrawal) / 12
  const today = (spendCents * 12) / rate(withdrawal)
  const T = today * (1 + inflationRate) ** (H / 12)
  const goal = { today: round(today), future: round(T), horizon: H }
  if (b.status !== 'Covered' || p.balances.some((v) => v.amountCents == null))
    return { ...goal, base: null }
  const holdings = p.balances.map((a) => ({
    ...a,
    value: (m: number) => a.amountCents! * (1 + rate(a.growth ?? growth)) ** (m / 12),
  }))
  const existing = (m: number) => holdings.reduce((v, a) => v + a.value(m), 0)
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
  const deferrals = simulate401k(p, b, max401k, retire)
  // Replace existing 401(k) deposits once, spreading annual payroll totals
  // over twelve months without rounding away fractional cents.
  const withExtra = both((i) => {
    const { current, added, match } = deferrals[i]
    const increase = added ? Math.max(0, (current + added + match) / 12 - b.pay[i].kMonthly) : 0
    return sum(savings[i], assigned[i]) + increase
  })
  const remaining = both((i) => sum(b.slosh[i], deferrals[i].cashChange, -assigned[i]))
  const growthToEnd = (m: number) => (1 + rateNew) ** ((H - m) / 12)
  // Only the new deposits compound at the common rate. Existing holdings
  // keep their own returns, even after both partners have stopped saving.
  const threshold = (m: number) => existing(m) + (T - final) / growthToEnd(m)
  const path = Array.from({ length: H + 1 }, (_, m) => {
    const held = existing(m)
    const values = both((i) => deposits(i ? withExtra : savings, retire, m))
    const expenses = spendCents * (1 + inflationRate) ** (m / 12)
    return {
      m,
      need: round(Math.max(0, threshold(m))),
      balances: both((i) => round(held + values[i])),
      eligible: both((i) => final + values[i] * growthToEnd(m) + tolerance >= T),
      replacesSpending: both((i) => (held + values[i] + tolerance) * monthlyRate >= expenses),
    }
  })
  const brokerage = both(() => cents(0))
  const hsa = both((i) => (p.retirement.includeHsa ? b.pay[i].hsaMonthly : cents(0)))
  for (const item of b.investmentRows) {
    if (item.accountType === 'taxAdvantaged') continue
    const amounts = item.accountType === 'hsa' ? hsa : brokerage
    amounts[0] = sum(amounts[0], item.parts[0])
    amounts[1] = sum(amounts[1], item.parts[1])
  }
  const bridgeOwner = bridge.until ?? (partners[0].age! < partners[1].age! ? 'a' : 'b')
  const untilAge = partners[bridgeOwner === 'a' ? 0 : 1].age!
  const accessMonth = Math.max(0, retirementAccessMonths - untilAge * 12)
  function earlyRetirement(i: 0 | 1) {
    const m = path.findIndex((row) => row.replacesSpending[i])
    if (m < 0) return null
    const expenses = spendCents! * (1 + inflationRate) ** (m / 12)
    const income = (existing(m) + deposits(i ? withExtra : savings, retire, m)) * monthlyRate
    const length = Math.max(0, accessMonth - m)
    const required = bridgeCost(length, expenses, inflationRate, bridge.cash ? 0 : rateNew)
    const holdingsAtStart = holdings.reduce(
      (v, a) => (a.accountType === 'brokerage' ? v + a.value(m) : v),
      0,
    )
    const startingExtra = i ? extra : 0
    const original = i ? assigned : [0, 0]
    const balance =
      holdingsAtStart +
      deposits(
        both((j) => brokerage[j] + original[j]),
        retire,
        m,
      )
    const result = {
      month: m,
      expenses: round(expenses),
      income: round(income),
      length,
      brokerage: round(balance),
    }
    // A bridge can extend decades past an early goal. A return near -100% can
    // overflow the bridge calculation even when the other milestones are valid.
    if (!Number.isSafeInteger(Math.ceil(required))) return { ...result, coverage: null }
    const gap = Math.max(0, required - balance)
    const additional = monthlyGap(gap, (amount) => {
      const next = split(Math.min(Number.MAX_SAFE_INTEGER, startingExtra + amount), funder, b.basis)
      return deposits(
        both((j) => next[j] - original[j]),
        retire,
        m,
      )
    })
    const shortfall =
      gap <= tolerance ? cents(0) : cents(Math.max(1, round(required) - result.brokerage))
    return { ...result, coverage: { required: round(required), gap: shortfall, additional } }
  }
  // Unlike the chart's search for the earliest crossing, access assumes each
  // partner stops contributing at their chosen coast age.
  function accessAt(m: number) {
    const age = both((i) => partners[i].age! * 12 + m)
    const ages = { a: age[0], b: age[1], shared: Math.min(...age) }
    return both((scenario) => {
      const { add, settle } = accountBalances(ages)
      const contributions = scenario ? withExtra : savings
      for (const a of holdings) add(a.accountType, a.owner, a.value(m))
      partners.forEach(({ id }, i) => {
        const multiplier = factor(Math.min(m, months[i]), m, rateNew)
        const taxable = brokerage[i] + (scenario ? assigned[i] : 0)
        add('brokerage', id, taxable * multiplier)
        add('hsa', id, hsa[i] * multiplier)
        add('taxAdvantaged', id, (contributions[i] - taxable - hsa[i]) * multiplier)
      })
      return settle(round(existing(m) + deposits(contributions, months, m)))
    })
  }
  const scenarios = both((i) => {
    const contributions = i ? withExtra : savings
    const atStop = existing(last) + deposits(contributions, months, last)
    const crossing = path.findIndex((row) => row.eligible[i])
    return {
      crossing,
      early: earlyRetirement(i),
      monthly: i
        ? sum(...savings, extra, ...deferrals.flatMap((v) => [v.monthlyAdded, v.monthlyMatchAdded]))
        : sum(...savings),
      atStop: round(atStop),
      difference: round(atStop - Math.max(0, threshold(last))),
      atRetirement: round(final + deposits(contributions, months, H)),
      miss: round(Math.max(0, T - final - deposits(contributions, retire, H))),
    }
  })
  return {
    ...goal,
    base: {
      ...base,
      coast: {
        required,
        months,
        last,
        assigned,
        deferrals,
        remaining,
        path,
        scenarios,
        accessAt,
        bridgeOwner,
      },
    },
  }
}
export type Projection = NonNullable<ReturnType<typeof project>>
export type Coast = NonNullable<NonNullable<Projection['base']>['coast']>
