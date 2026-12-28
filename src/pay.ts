import { both, cents, divide, monthly, rate, ratio, round, sum, usd } from './money'
import type { Pair } from './money'
import type { Entry, Person, Plan } from './model'

export const employeeLimit = cents(2450000)
export const additionsLimit = cents(7200000)

export const rules = (joint: boolean) => ({
  federal: {
    deduction: joint ? 32200 : 16100,
    limits: joint
      ? [0, 24800, 100800, 211400, 403550, 512450, 768700]
      : [0, 12400, 50400, 105700, 201775, 256225, 640600],
    rates: [10, 12, 22, 24, 32, 35, 37],
  },
  california: {
    deduction: joint ? 11800 : 5900,
    limits: [0, 11456, 27157, 42861, 59498, 75197, 384109, 460927, 768213].map((v) =>
      joint ? v * 2 : v,
    ),
    rates: [1, 2, 4, 6, 8, 9.3, 10.3, 11.3, 12.3],
  },
  credit: joint ? 316 : 158,
  additional: joint ? 250000 : 200000,
})
export function progressive(taxable: number, rule: ReturnType<typeof rules>['federal']) {
  // Tenths of a percentage point, summed before the sole settlement.
  let scaled = 0n
  rule.limits.forEach((start, i) => {
    const portion = Math.max(0, Math.min(taxable, (rule.limits[i + 1] ?? Infinity) * 100) - start * 100)
    scaled += BigInt(portion) * BigInt(Math.round(rule.rates[i] * 10))
  })
  return cents(Number((scaled + 500n) / 1000n))
}
export function annual(entry: Entry, gross: number, checks: number) {
  if (entry.method === 'percent') return round(gross * rate(entry.percent ?? 0))
  return cents((entry.amountCents ?? 0) * (entry.method === 'check' ? checks : 1))
}
const matchCeiling = (p: Person, gross: number) => gross * rate(p.ceiling ?? 0)
function employerMatch(p: Person, gross: number, deferrals: number) {
  return round(rate(p.matchRate ?? 0) * Math.min(deferrals, matchCeiling(p, gross)))
}

export function contributionTargets(p: Person, gross: number) {
  const additions = Math.min(gross, additionsLimit)
  // The employer's contribution can grow with the employee's. Find the largest
  // whole-cent deferral that still fits both limits after recalculating the match.
  let limit = 0
  let high = Math.min(employeeLimit, additions)
  while (limit < high) {
    const amount = Math.ceil((limit + high) / 2)
    if (amount + employerMatch(p, gross, amount) <= additions) limit = amount
    else high = amount - 1
  }
  const ceiling = matchCeiling(p, gross)
  const maxMatch = employerMatch(p, gross, limit)
  return {
    limit,
    maxMatch,
    matchTarget: Math.min(limit, Math.ceil(ceiling - Number.EPSILON * ceiling)),
    matchCapped: maxMatch < employerMatch(p, gross, ceiling),
  }
}

export function wages(p: Person) {
  const gross =
    p.job === 'none'
      ? cents(0)
      : p.job === 'hourly'
        ? round((p.payCents ?? 0) * (p.hours ?? 0) * (p.weeks ?? 0))
        : cents(p.payCents ?? 0)
  const amount = (e: Entry) => (p.job === 'none' ? cents(0) : annual(e, gross, p.checks))
  const insurance = amount(p.insurance),
    other = amount(p.other),
    hsa = amount(p.hsa),
    employerHsa = amount(p.employerHsa),
    traditional = amount(p.traditional),
    roth = amount(p.roth)
  const deferrals = sum(traditional, roth)
  const match = employerMatch(p, gross, deferrals)
  const fica = cents(Math.max(0, gross - insurance - hsa))
  const federal = cents(Math.max(0, fica - traditional))
  const california = cents(Math.max(0, sum(gross, employerHsa, -insurance, -traditional)))
  const warnings: string[] = []
  if (deferrals > employeeLimit)
    warnings.push(
      'Check traditional and Roth 401(k) contributions against the ' +
        usd(employeeLimit) +
        ' employee limit.',
    )
  if (sum(deferrals, match) > Math.min(additionsLimit, gross))
    warnings.push(
      'Check contributions and match against pay and the ' +
        usd(additionsLimit) +
        ' annual additions limit.',
    )
  const limit = p.familyHsa ? 875000 : 440000
  if (sum(hsa, employerHsa) > limit)
    warnings.push('Check employee and employer HSA contributions against the ' + usd(limit) + ' limit.')
  return {
    gross,
    insurance,
    other,
    hsa,
    employerHsa,
    traditional,
    roth,
    match,
    fica,
    federal,
    california,
    warnings,
  }
}
export function incomes(plan: Plan) {
  const base = both((i) => wages(plan.partners[i]))
  const rule = rules(plan.joint)
  function shared(key: 'federal' | 'california' | 'fica', tax: (v: number) => number) {
    const amounts = both((i) => base[i][key])
    if (!plan.joint) return both((i) => cents(tax(amounts[i])))
    const combined = sum(...amounts)
    return combined ? divide(tax(combined), ...amounts) : both(() => cents(0))
  }
  const federalTax = shared('federal', (v) =>
    progressive(v - rule.federal.deduction * 100, rule.federal),
  )
  const stateTax = shared('california', (v) =>
    Math.max(0, progressive(v - rule.california.deduction * 100, rule.california) - rule.credit * 100),
  )
  const surtax = shared('california', (v) =>
    ratio(Math.max(0, v - rule.california.deduction * 100 - 100000000), 1, 100),
  )
  const additional = shared('fica', (v) => ratio(Math.max(0, v - rule.additional * 100), 9, 1000))
  if (
    plan.joint &&
    plan.partners.some((p) => p.familyHsa) &&
    sum(...base.flatMap((v) => [v.hsa, v.employerHsa])) > 875000
  )
    base[0].warnings.push('Review both HSAs against the combined ' + usd(875000) + ' family limit.')
  return both((i) => {
    const w = base[i]
    const taxes = {
      federal: federalTax[i],
      california: stateTax[i],
      surtax: surtax[i],
      social: ratio(Math.min(w.fica, 18450000), 62, 1000),
      medicare: ratio(w.fica, 145, 10000),
      additional: additional[i],
      sdi: ratio(w.fica, 13, 1000),
    }
    const totalTax = sum(...Object.values(taxes))
    const takeHome = sum(w.gross, -totalTax, -w.insurance, -w.other, -w.hsa, -w.traditional, -w.roth)
    const cash = monthly(takeHome),
      matchMonthly = monthly(w.match)
    const basis = sum(cash, matchMonthly)
    const hsaMonthly = sum(monthly(w.hsa), monthly(w.employerHsa))
    const kMonthly = sum(monthly(w.traditional), monthly(w.roth), matchMonthly)
    const payroll = sum(kMonthly, hsaMonthly)
    return {
      ...w,
      taxes,
      totalTax,
      takeHome,
      cash,
      matchMonthly,
      basis,
      hsaMonthly,
      kMonthly,
      payroll,
      net: sum(cash, payroll),
    }
  })
}
export type Income = ReturnType<typeof incomes>[0]
export function payErrors(plan: Plan, names: Pair<string>, pay: Pair<Income>) {
  const errors: string[] = []
  if (!plan.resident) errors.push('Estimates require two California residents.')
  plan.partners.forEach((p, i) => {
    if (!p.name.trim()) errors.push('Enter a name for ' + names[i] + '.')
    if (p.age == null) errors.push('Enter the current age for ' + names[i] + '.')
    if (p.job !== 'none') {
      if (p.payCents == null) errors.push('Enter pay for ' + names[i] + ' or select no income.')
      if (p.job === 'hourly' && (!p.hours || !p.weeks))
        errors.push('Check weekly hours and paid weeks for ' + names[i] + '.')
      if (pay[i].takeHome < 0) errors.push('Deductions and tax exceed pay for ' + names[i] + '.')
      if ((p.matchRate && p.ceiling == null) || (p.ceiling && p.matchRate == null))
        errors.push('Enter both match fields for ' + names[i] + '.')
    }
  })
  if (sum(...pay.map((p) => p.cash)) <= 0) errors.push('Enter positive household take-home pay.')
  return errors
}
