import { byOwner } from './contributions'
import type { Balance, Plan } from './model'
import { both, divide, rate, sum } from './money'
import type { Cents } from './money'

export const retirementAccessMonths = 59.5 * 12
export const hsaAccessMonths = 65 * 12

type Position = Pick<Balance, 'owner' | 'accountType'> & { value: (month: number) => number }

export function retirementSplits(plan: Plan) {
  const { jointPercentA = 50, spendingPercentA = 50 } = plan.retirement
  return {
    joint: [jointPercentA, 100 - jointPercentA] as const,
    spending: [spendingPercentA, 100 - spendingPercentA] as const,
  }
}

// Compare two separate retirement decisions against one common, pre-withdrawal
// portfolio at the household goal. Each joint dollar is allocated only once.
export function independentRetirement(
  plan: Plan,
  positions: Position[],
  horizon: number,
  finalBalance: Cents,
  finalTarget: Cents,
) {
  const { spendCents, growth, inflation, withdrawal } = plan.retirement
  const shares = retirementSplits(plan)
  const spending = divide(spendCents!, ...shares.spending)
  const targets = divide(finalTarget, ...shares.spending)
  const initialAge = both((i) => plan.partners[i].age! * 12)
  const ages = { a: initialAge[0], b: initialAge[1], shared: Math.min(...initialAge) }
  const monthlyRate = rate(withdrawal!) / 12
  const price = 1 + rate(inflation!)
  const tolerance = 0.0001

  // Present cost of N monthly payments, starting immediately. At each
  // release date, earlier accounts must cover all payments up to that date.
  const ratio = (price / (1 + rate(growth!))) ** (1 / 12)
  const cost = [0]
  for (let n = 1; n <= hsaAccessMonths - ages.shared; n++) cost.push(1 + ratio * cost[n - 1])

  const final = { a: 0, b: 0, shared: 0 }
  const assets = positions
    .map(({ owner, accountType, value }) => {
      final[owner] += value(horizon)
      const unlock =
        accountType === 'brokerage'
          ? 0
          : accountType === 'taxAdvantaged'
            ? retirementAccessMonths - ages[owner]
            : accountType === 'hsa'
              ? hsaAccessMonths - ages[owner]
              : Infinity
      return { owner, unlock, value }
    })
    .sort((a, b) => a.unlock - b.unlock)
  const balances = byOwner(final, finalBalance)
  const joint = divide(balances.shared, ...shares.joint)

  return both((i) => {
    const id = plan.partners[i].id
    const fraction = rate(shares.joint[i])
    const personal = assets.filter((v) => v.owner === id || (v.owner === 'shared' && fraction > 0))
    const own = balances[id]
    const total = sum(own, joint[i])
    const hasUnknown = personal.some((a) => a.unlock === Infinity && a.value(horizon) > 0)
    // Apply the percentage before rounding the displayed spending to cents.
    const monthlySpending = spendCents! * rate(shares.spending[i])
    let fundedMonth: number | null = null
    let readyMonth: number | null = null
    for (let m = 0; m <= horizon; m++) {
      const expense = monthlySpending * price ** (m / 12)
      let accessible = 0
      let bridged = true
      for (const asset of personal) {
        if (asset.unlock === Infinity) continue
        const amount = asset.value(m) * (asset.owner === id ? 1 : fraction)
        if (!amount) continue
        if (asset.unlock > m && accessible + tolerance < expense * cost[asset.unlock - m])
          bridged = false
        accessible += amount
      }
      if ((accessible + tolerance) * monthlyRate < expense) continue
      fundedMonth ??= m
      if (bridged) {
        readyMonth = m
        break
      }
    }
    return {
      spending: spending[i],
      fundedMonth,
      readyMonth,
      goal: { own, joint: joint[i], total, target: targets[i], hasUnknown },
    }
  })
}
