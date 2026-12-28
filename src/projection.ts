import { both, cents, divide, monthly, rate, round, sum } from './money'
import type { Cents, Pair } from './money'
import type { Balance, Plan } from './model'
import type { Budget } from './budget'
import { split } from './budget'
import { byOwner, monthlySources } from './contributions'
import type { Adjustments } from './contributions'
import { contributionTargets, incomes } from './pay'
import { independentRetirement, retirementAccessMonths, unlockMonth } from './independence'
export { retirementAccessMonths }
export type Funder = 'a' | 'b' | 'proportional'
export type Max401k = Pair<{ target: 'match' | 'limit'; type: 'traditional' | 'roth' } | null>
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

type Position = Pick<Balance, 'owner' | 'accountType'> & {
  unlock: number
  drawdownFactor: number
  value: (month: number) => number
  parts?: Pair<number>
}

export type Dollars = 'future' | 'today'
const priceIndex = (month: number, inflation: number) => (1 + inflation) ** (month / 12)

function accountBalances(m: number, months: Pair<number>, inflation: number) {
  const price = priceIndex(m, inflation)
  // Each deposit is valued at its own month-end, including after deposits stop.
  const paid = both((i) => factor(Math.min(m, months[i]), 0, inflation))
  const values = { brokerage: 0, taxAdvantaged: 0, hsa: 0, unknown: 0 }
  const reserved = { taxAdvantaged: 0, hsa: 0 }
  const balances = { a: 0, b: 0, shared: 0 }
  const deposits = { a: 0, b: 0, shared: 0 }
  function add({ accountType: type, owner, parts, unlock }: Position, amount: number) {
    const value = amount / price
    balances[owner] += value
    if (parts) deposits[owner] += parts[0] * paid[0] + parts[1] * paid[1]
    values[type ?? 'unknown'] += value
    if ((type === 'taxAdvantaged' || type === 'hsa') && m < unlock) reserved[type] += value
  }
  function settle(amount: number) {
    const total = round(amount / price)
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
    const contributed = round(deposits.a + deposits.b + deposits.shared)
    return {
      total,
      contributed,
      balances: byOwner(balances, total),
      deposits: byOwner(deposits, contributed),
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

type Snapshot = ReturnType<ReturnType<typeof accountBalances>['settle']>
type SpendingGap = 'empty' | 'restricted' | undefined
export type TimelineMonth = {
  m: number
  planned: Pair<Cents>
  drawdown?: {
    spending: Cents
    withdrawn: Pair<Cents>
    accounts: Pair<Snapshot>
    shortfall: Pair<SpendingGap>
  }
}

// The goal month is the balance before the first payment. Each subsequent
// point includes a start-of-month withdrawal and one month of growth.
function drawdown(
  positions: Pair<Position[]>,
  horizon: number,
  years: number,
  spendingAt: (m: number) => number,
  months: Pair<number>,
  displayInflation: number,
) {
  const portfolios = both((i) => positions[i].map((asset) => ({ asset, amount: asset.value(horizon) })))
  const rows: TimelineMonth[] = []
  for (let m = horizon; m < horizon + 12 * years; m++) {
    const spending = spendingAt(m)
    const price = priceIndex(m, displayInflation)
    const withdrawn = both(() => cents(0))
    const shortfall = both<SpendingGap>(() => undefined)
    const accounts = both((i) => {
      const portfolio = portfolios[i]
      let available = 0
      for (const { asset, amount } of portfolio) {
        if (asset.unlock <= m) available += amount
      }
      // Draw proportionally from accessible balances without borrowing
      // against later access dates.
      const payment = Math.min(spending, available)
      withdrawn[i] = round(payment / price)
      const remaining = available ? (available - payment) / available : 0
      const { add, settle } = accountBalances(m + 1, months, displayInflation)
      let total = 0
      for (const position of portfolio) {
        const { asset } = position
        if (asset.unlock <= m) position.amount *= remaining
        position.amount *= asset.drawdownFactor
        total += position.amount
        add(asset, position.amount)
      }
      // Changing display units must never move a shortfall or hide restricted funds.
      if (payment < spending && round(payment) < round(spending))
        shortfall[i] = round(total) === 0 ? 'empty' : 'restricted'
      return settle(total)
    })
    rows.push({
      m: m + 1,
      planned: both((i) => accounts[i].total),
      drawdown: { spending: round(spending / price), withdrawn, accounts, shortfall },
    })
  }
  return rows
}

export function duration(months: number) {
  return (
    [months >= 12 ? Math.floor(months / 12) + 'y' : '', months % 12 ? (months % 12) + 'm' : '']
      .filter(Boolean)
      .join(' ') || '0m'
  )
}
// Omit inline labels in tables that already identify the partners in the header.
export function ages(plan: Plan, m: number, names?: Pair<string>) {
  const [a, b] = plan.partners.map((v) => duration(v.age! * 12 + m))
  if (a === b) return names ? 'Age ' + a : a
  return names ? names[0] + ' ' + a + ' / ' + names[1] + ' ' + b : a + ' / ' + b
}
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
  adjustments: Adjustments = {},
) {
  const { spendCents, withdrawal, inflation, growth, postRetirementGrowth } = p.retirement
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
  // An explicit retirement return models a portfolio-wide allocation change.
  // Otherwise each holding keeps its existing rate through drawdown.
  const drawdownFactor = (override?: number | null) =>
    (1 + rate(postRetirementGrowth ?? override ?? growth)) ** (1 / 12)
  const inflationRate = rate(inflation)
  const spendingAt = (m: number) => spendCents * priceIndex(m, inflationRate)
  const monthlyRate = rate(withdrawal) / 12
  const today = (spendCents * 12) / rate(withdrawal)
  const T = today * priceIndex(H, inflationRate)
  const goal = { today: round(today), future: round(T), horizon: H }
  if (b.status !== 'Covered' || p.balances.some((v) => v.amountCents == null))
    return { ...goal, base: null }
  const holdings = p.balances.map((a) => ({
    ...a,
    unlock: unlockMonth(p, a.owner, a.accountType),
    drawdownFactor: drawdownFactor(a.growth),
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
  if (partners.some((v) => v.stop != null && (v.stop < v.age! || v.stop > v.retire!)))
    return { ...goal, base: { ...base, coast: null } }
  const months = both((i) => ((partners[i].stop ?? partners[i].retire!) - partners[i].age!) * 12)
  const last = Math.max(...months)
  const required = minimum(gap, months, savings, H, rateNew)
  const weights = adjustments.extraWeights
  const assign = (amount: number) =>
    weights && sum(...weights) ? divide(amount, ...weights) : split(amount, funder, b.basis)
  const assigned = assign(extra)
  const deferrals = simulate401k(p, b, max401k, retire)
  const sources = [monthlySources(p, b), monthlySources(p, b, adjustments.investments)]
  sources[1].push({
    name: 'Extra brokerage',
    type: 'brokerage',
    owner: adjustments.owner ?? (funder === 'proportional' ? 'shared' : funder),
    parts: assigned,
  })
  const cashDelta = both((i) =>
    sum(...sources[1].map((v) => v.parts[i]), ...sources[0].map((v) => -v.parts[i])),
  )
  // Replace existing 401(k) deposits once, spreading annual payroll totals
  // over twelve months without rounding away fractional cents.
  const withExtra = both((i) => {
    const { current, added, match } = deferrals[i]
    const increase = added ? Math.max(0, (current + added + match) / 12 - b.pay[i].kMonthly) : 0
    if (increase)
      sources[1].push({
        name: 'Extra 401(k)',
        type: 'taxAdvantaged',
        owner: partners[i].id,
        parts: both((j) => (i === j ? increase : 0)),
      })
    return sum(savings[i], cashDelta[i]) + increase
  })
  const remaining = both((i) => sum(b.slosh[i], deferrals[i].cashChange, -cashDelta[i]))
  const growthToEnd = (m: number) => (1 + rateNew) ** ((H - m) / 12)
  // Only the new deposits compound at the common rate. Existing holdings
  // keep their own returns, even after both partners have stopped saving.
  const threshold = (m: number) => existing(m) + (T - final) / growthToEnd(m)
  const plannedAt = (m: number, i: 0 | 1, held = existing(m)) =>
    held + deposits(i ? withExtra : savings, months, m)
  const path = Array.from({ length: H + 1 }, (_, m) => {
    const held = existing(m)
    // Only the earlier-retirement check assumes saving until eligibility.
    const values = both((i) => deposits(i ? withExtra : savings, retire, m))
    const expenses = spendingAt(m)
    return {
      m,
      need: round(Math.max(0, threshold(m))),
      balances: both((i) => round(held + values[i])),
      planned: both((i) => round(plannedAt(m, i, held))),
      eligible: both((i) => final + values[i] * growthToEnd(m) + tolerance >= T),
      replacesSpending: both((i) => (held + values[i] + tolerance) * monthlyRate >= expenses),
    }
  })
  const bridgeOwner = bridge.until ?? (partners[0].age! < partners[1].age! ? 'a' : 'b')
  const untilAge = partners[bridgeOwner === 'a' ? 0 : 1].age!
  const accessMonth = Math.max(0, retirementAccessMonths - untilAge * 12)
  function earlyRetirement(i: 0 | 1) {
    const m = path.findIndex((row) => row.replacesSpending[i])
    if (m < 0) return null
    const expenses = spendingAt(m)
    const income = (existing(m) + deposits(i ? withExtra : savings, retire, m)) * monthlyRate
    const length = Math.max(0, accessMonth - m)
    const required = bridgeCost(length, expenses, inflationRate, bridge.cash ? 0 : rateNew)
    const holdingsAtStart = holdings.reduce(
      (v, a) => (a.accountType === 'brokerage' ? v + a.value(m) : v),
      0,
    )
    const startingExtra = i ? extra : 0
    const original = i ? assigned : [0, 0]
    const brokerage = sources[i].filter((s) => s.type === 'brokerage')
    const balance =
      holdingsAtStart +
      deposits(
        both((j) => sum(...brokerage.map((s) => s.parts[j]))),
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
      const next = assign(Math.min(Number.MAX_SAFE_INTEGER, startingExtra + amount))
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
  // Each funding share stops on its own schedule. Ownership determines
  // which account receives the money and when it becomes accessible.
  const positions = both((i): Position[] => [
    ...holdings,
    ...sources[i].map(({ type, owner, parts }) => ({
      owner,
      accountType: type,
      unlock: unlockMonth(p, owner, type),
      drawdownFactor: drawdownFactor(),
      value: (m: number) => deposits(parts, months, m),
      parts,
    })),
  ])
  function accessAt(m: number, dollars: Dollars = 'future') {
    return both((scenario) => {
      const { add, settle } = accountBalances(m, months, dollars === 'today' ? inflationRate : 0)
      for (const asset of positions[scenario]) add(asset, asset.value(m))
      return settle(plannedAt(m, scenario))
    })
  }
  // Keep the savings milestones and overview independent of the chart's time span.
  function timeline(years: number, dollars: Dollars = 'future'): TimelineMonth[] {
    const displayInflation = dollars === 'today' ? inflationRate : 0
    const saving = displayInflation
      ? path.map(({ m }) => {
          const price = priceIndex(m, displayInflation)
          const held = existing(m)
          return { m, planned: both((i) => round(plannedAt(m, i, held) / price)) }
        })
      : path
    return [...saving, ...drawdown(positions, H, years, spendingAt, months, displayInflation)]
  }
  const scenarios = both((i) => {
    const contributions = i ? withExtra : savings
    // Compare the configured monthly amounts, independent of the month
    // selected on the chart or when each person stops contributing.
    const monthly = round(contributions[0] + contributions[1])
    const received = { a: 0, b: 0, shared: 0 }
    for (const { owner, parts } of sources[i]) received[owner] += parts[0] + parts[1]
    const atStop = existing(last) + deposits(contributions, months, last)
    const crossing = path.findIndex((row) => row.eligible[i])
    return {
      crossing,
      early: earlyRetirement(i),
      monthly,
      monthlyByOwner: byOwner(received, monthly),
      atStop: round(atStop),
      difference: round(atStop - Math.max(0, threshold(last))),
      atRetirement: path[H].planned[i],
      miss: round(Math.max(0, T - final - deposits(contributions, retire, H))),
    }
  })
  function independent(scenario: 0 | 1) {
    return independentRetirement(p, positions[scenario], H, path[H].planned[scenario], goal.future)
  }
  return {
    ...goal,
    base: {
      ...base,
      coast: {
        required,
        months,
        last,
        assigned,
        customFunding: !!weights && !!sum(...weights),
        cashDelta,
        deferrals,
        remaining,
        path,
        timeline,
        scenarios,
        independent,
        accessAt,
        bridgeOwner,
      },
    },
  }
}
export type Projection = NonNullable<ReturnType<typeof project>>
export type Coast = NonNullable<NonNullable<Projection['base']>['coast']>
