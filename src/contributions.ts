import { split } from './budget'
import type { Budget } from './budget'
import { investmentOwner, owners } from './model'
import type { Balance, Owner, Plan } from './model'
import { both, cents, monthly, round, sum } from './money'
import type { Cents, Pair } from './money'

export type Adjustments = {
  owner?: Owner
  investments?: Record<string, Cents>
  extraWeights?: Pair<Cents>
}

// A contribution belongs to one account, even when both partners fund it.
// Keep the funding split for cash flow and each partner's last deposit date.
export type Contribution = {
  name: string
  owner: Owner
  type: NonNullable<Balance['accountType']>
  parts: Pair<number>
}

export function monthlySources(plan: Plan, b: Budget, amounts?: Adjustments['investments']) {
  const sources: Contribution[] = b.investmentRows.map((item) => ({
    name: item.name,
    owner: investmentOwner(item),
    type: item.accountType ?? 'brokerage',
    parts:
      amounts && Object.hasOwn(amounts, item.id)
        ? split(amounts[item.id], item.split, b.basis)
        : item.parts,
  }))
  b.pay.forEach((pay, i) => {
    const owner = plan.partners[i].id
    function payroll(name: string, type: Contribution['type'], amount: Cents) {
      if (amount) sources.push({ name, type, owner, parts: both((j) => (i === j ? amount : 0)) })
    }
    payroll('Traditional 401(k)', 'taxAdvantaged', monthly(pay.traditional))
    payroll('Roth 401(k)', 'taxAdvantaged', monthly(pay.roth))
    payroll('Employer match', 'taxAdvantaged', pay.matchMonthly)
    if (plan.retirement.includeHsa) {
      payroll('Payroll HSA', 'hsa', monthly(pay.hsa))
      payroll('Employer HSA', 'hsa', monthly(pay.employerHsa))
    }
  })
  return sources
}

function total(values: (number | null)[]) {
  return values.every((v) => v !== null) ? sum(...values) : null
}

export function currentAccounts(plan: Plan, b: Budget) {
  const sources = monthlySources(plan, b)
  const rows = owners.map((owner) => {
    const holdings = plan.balances.filter((v) => v.owner === owner)
    const deposits = sources.filter((v) => v.owner === owner)
    return {
      owner,
      holdings,
      deposits,
      balance: total(holdings.map((v) => v.amountCents)),
      monthly: b.status === 'Incomplete' ? null : sum(...deposits.flatMap((v) => v.parts)),
    }
  })
  return {
    rows,
    balance: total(rows.map((r) => r.balance)),
    monthly: total(rows.map((r) => r.monthly)),
  }
}

// Round cumulative amounts so fractional payroll cents can't take a cent
// from an exact joint deposit when both individual amounts round up.
export function byOwner(values: Record<Owner, number>, total: Cents) {
  const a = values.b || values.shared ? Math.min(total, round(values.a)) : total
  const individual = values.shared ? Math.min(total, round(values.a + values.b)) : total
  return { a: cents(a), b: cents(individual - a), shared: cents(total - individual) }
}
