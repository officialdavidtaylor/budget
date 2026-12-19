import { both, cents, divide, funding, sum, weight } from './money'
import type { Pair } from './money'
import { labels } from './model'
import type { Plan, Expense } from './model'
import { incomes, payErrors } from './pay'

export function split(amount: number, rule: Expense['split'], basis: Pair<number>) {
  switch (rule) {
    case 'equal':
      return divide(amount, 1, 1)
    case 'a':
      return divide(amount, 1, 0)
    case 'b':
      return divide(amount, 0, 1)
    case 'proportional':
      return divide(amount, ...basis)
  }
}
export function line(e: Expense, basis: Pair<number>) {
  const original = e.amountCents ?? 0
  const amount = e.cadence === 'annual' ? funding(original) : cents(original)
  return {
    ...e,
    amount,
    cushion: e.cadence === 'annual' ? cents(cents(amount * 12) - original) : 0,
    parts: split(amount, e.split, basis),
  }
}
export function budget(plan: Plan) {
  const names = labels(plan),
    pay = incomes(plan)
  const errors = payErrors(plan, names, pay)
  const ready = !errors.length
  const cash = both((i) => pay[i].cash),
    total = sum(...cash)
  const basis = both((i) => pay[i].basis)
  const shares = both((i) => weight(basis[i], sum(...basis)))
  const items = plan.expenses.filter((e) => e.amountCents != null || !e.starter)
  const groups = plan.categories
    .filter((c) => !c.archived)
    .map((c) => {
      const rows = items
        .filter((e) => e.categoryId === c.id)
        .map((e) => {
          if (e.amountCents === null || !e.name.trim())
            errors.push('Complete the amount and name for ' + (e.name || 'an item in ' + c.name) + '.')
          // Unavailable shares are never displayed until both pay records are valid.
          return line(e, ready ? basis : [1, 1])
        })
      return {
        ...c,
        rows,
        parts: both((i) => sum(...rows.map((r) => r.parts[i]))),
        amount: sum(...rows.map((r) => r.amount)),
      }
    })
  const planned = both((i) => sum(...groups.map((c) => c.parts[i])))
  const cost = sum(...planned)
  const slosh = both((i) => sum(cash[i], -planned[i])),
    left = sum(...slosh)
  const status = errors.length ? 'Incomplete' : slosh.some((v) => v < 0) ? 'Shortfall' : 'Covered'
  const investmentRows = groups.filter((c) => c.invest).flatMap((c) => c.rows)
  const investments = both((i) => sum(...investmentRows.map((r) => r.parts[i])))
  const payroll = sum(...pay.map((p) => p.payroll))
  const investing = weight(sum(payroll, ...investments), sum(...pay.map((p) => p.net)))
  const savings = both((i) =>
    sum(investments[i], pay[i].kMonthly, plan.retirement.includeHsa ? pay[i].hsaMonthly : 0),
  )
  return {
    names,
    pay,
    errors,
    ready,
    cash,
    total,
    basis,
    shares,
    groups,
    planned,
    cost,
    slosh,
    left,
    status,
    investmentRows,
    investments,
    payroll,
    investing,
    savings,
  }
}
export type Budget = ReturnType<typeof budget>
