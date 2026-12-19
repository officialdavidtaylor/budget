import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budget, split } from '../src/budget'
import { annual, incomes, progressive, rules, wages } from '../src/pay'
import { cents, divide, funding, monthly, parseMoney, pct, round, sum, usd } from '../src/money'
import { createPlan, planSchema } from '../src/model'
import { minimum, project } from '../src/projection'
import { makeSnapshot, validate } from '../src/storage'

test('USD text, integer precision and ties', () => {
  assert.equal(sum(parseMoney('0.10')!, parseMoney('0.20')!), 30)
  assert.equal(usd(30), '$0.30')
  assert.equal(usd(parseMoney('123,456.7')), '$123,456.70')
  assert.equal(parseMoney('500.00'), 50000)
  assert.equal(parseMoney('0'), 0)
  for (const s of ['', '1.005', '1e3', '-1', '+2', '1,12', '0 00', '90071992547409.92'])
    assert.equal(parseMoney(s), null)
  assert.throws(() => sum(Number.MAX_SAFE_INTEGER, 1))
  assert.equal(round(1.005 * 100), 101)
  assert.equal(round(-1.005 * 100), -101)
  assert.equal(monthly(5), 0)
  assert.equal(monthly(6), 1)
})
test('annual funding ceiling and exact allocation, including large amounts', () => {
  assert.equal(funding(100000), 8334)
  assert.equal(funding(120000), 10000)
  assert.deepEqual(divide(8334, 3, 2), [5000, 3334])
  assert.deepEqual(divide(201, 1, 1), [101, 100])
  assert.deepEqual(split(1001, 'equal', [0, 0]), [501, 500])
  assert.deepEqual(divide(10000, 1, 2), [3333, 6667])
  assert.deepEqual(divide(Number.MAX_SAFE_INTEGER, 1, 1), [4503599627370496, 4503599627370495])
  assert.deepEqual(divide(1, 499999, 500001), [0, 1])
  assert.deepEqual(divide(1, 500001, 499999), [1, 0])
  assert.throws(() => divide(1, 0, 0))
  for (let i = 0; i < 12000; i++) {
    const goal = i * 193
    const n = funding(goal)
    assert.ok(12 * n - goal >= 0 && 12 * n - goal <= 11)
    assert.equal(sum(...divide(n, i + 1, 12000 - i)), n)
  }
})
test('salary, hourly pay, benefits, ceiling and entry methods', () => {
  const p = createPlan().partners[0]
  p.job = 'hourly'
  p.hours = 40
  p.weeks = 50
  p.payCents = cents(3000)
  assert.equal(wages(p).gross, 6000000)
  assert.equal(
    annual({ method: 'check', amountCents: cents(12500), percent: null }, 6000000, 24),
    300000,
  )
  assert.equal(annual({ method: 'percent', amountCents: null, percent: 5 }, 6000000, 24), 300000)
  p.job = 'salary'
  p.payCents = cents(10000000)
  p.traditional.amountCents = cents(500000)
  p.roth.amountCents = cents(100000)
  p.matchRate = 50
  p.ceiling = 5
  p.hsa.amountCents = cents(200000)
  p.employerHsa.amountCents = cents(100000)
  p.insurance.amountCents = cents(100000)
  const w = wages(p)
  assert.deepEqual(
    [w.gross, w.match, w.federal, w.california, w.fica],
    [10000000, 250000, 9200000, 9500000, 9700000],
  )
})
function monthlyExample() {
  const plan = createPlan()
  const [a, b] = plan.partners
  a.name = 'Alex'
  b.name = 'Sam'
  a.age = b.age = 35
  a.payCents = cents(10000000)
  b.payCents = cents(6500000)
  a.traditional.amountCents = cents(600000)
  a.matchRate = 50
  a.ceiling = 6
  const pay = incomes(plan)
  a.other.amountCents = cents(pay[0].takeHome - 6000000)
  b.other.amountCents = cents(pay[1].takeHome - 4200000)
  plan.expenses[0].amountCents = cents(300000)
  plan.expenses[6].amountCents = cents(80000)
  plan.expenses[12].amountCents = cents(30000)
  plan.expenses[11].amountCents = cents(50000)
  return plan
}
test('PRD monthly plan, individual shortfall, employer match and equal rent', () => {
  const plan = monthlyExample()
  const result = budget(plan)
  assert.equal(result.status, 'Covered')
  assert.deepEqual(result.shares.map(pct), ['60.0%', '40.0%'])
  assert.deepEqual([result.total, ...result.slosh], [850000, 220000, 170000])
  plan.expenses[0].split = 'equal'
  assert.deepEqual(budget(plan).slosh, [250000, 140000])
  plan.partners[0].matchRate = 0
  plan.partners[0].ceiling = 0
  assert.equal(budget(plan).total, 850000)
  assert.notEqual(budget(plan).shares[0], 0.6)
  plan.partners[0].matchRate = 50
  plan.partners[0].ceiling = 6
  plan.expenses[12].amountCents = cents(290000)
  plan.expenses[3].amountCents = cents(90000)
  plan.expenses[3].split = 'b'
  assert.deepEqual(budget(plan).slosh, [-10000, 50000])
  assert.equal(budget(plan).status, 'Shortfall')
})
test('empty inputs, explicit zero, category names and no double counting', () => {
  const plan = monthlyExample()
  for (const e of plan.expenses) e.amountCents = null
  plan.expenses[11].amountCents = cents(100000)
  plan.expenses[12].amountCents = cents(20000)
  for (const index of [6, 7]) plan.categories[index].name += ' renamed'
  const b = budget(plan)
  assert.equal(b.cost, 120000)
  assert.equal(sum(...b.groups.map((c) => c.amount), b.left), b.total)
  assert.deepEqual(b.investments, [0, 0])
  plan.partners[1].payCents = null
  assert.equal(budget(plan).status, 'Incomplete')
  plan.partners[1].job = 'none'
  assert.deepEqual(budget(plan).shares, [1, 0])
})
test('2026 single and joint liabilities and payroll boundaries', () => {
  const plan = createPlan(true)
  const singles = incomes(plan)
  assert.deepEqual(
    singles.map((s) => s.taxes.federal),
    [1202600, 608600],
  )
  assert.deepEqual(
    singles.map((s) => s.taxes.california),
    [442726, 208912],
  )
  plan.joint = true
  const joint = incomes(plan)
  assert.equal(sum(...joint.map((v) => v.taxes.federal)), 1811200)
  assert.equal(sum(...joint.map((v) => v.taxes.california)), 634352)
  for (const isJoint of [false, true]) {
    const rule = rules(isJoint)
    for (const item of [rule.california, rule.federal]) {
      let lower = 0
      for (let i = 0; i < item.limits.length; i++) {
        const start = item.limits[i] * 100
        if (i) lower += ((start - item.limits[i - 1] * 100) * item.rates[i - 1]) / 100
        for (const n of [-1, 0, 1, 100])
          assert.equal(
            progressive(start + n, item),
            round(Math.max(0, lower + (n * item.rates[n < 0 ? Math.max(i - 1, 0) : i]) / 100)),
          )
      }
    }
    const p = createPlan()
    p.joint = isJoint
    p.partners[1].job = 'none'
    for (const delta of [-1, 0, 1, 100]) {
      p.partners[0].payCents = cents(18450000 + delta)
      assert.equal(incomes(p)[0].taxes.social, round(Math.min(18450000, 18450000 + delta) * 0.062))
      p.partners[0].payCents = cents(rule.additional * 100 + delta)
      assert.equal(incomes(p)[0].taxes.additional, round(Math.max(0, delta) * 0.009))
      p.partners[0].payCents = cents(100000000 + rule.california.deduction * 100 + delta)
      assert.equal(incomes(p)[0].taxes.surtax, round(Math.max(0, delta) * 0.01))
    }
  }
})
test('Coast FIRE fixture, affordability and first passing month', () => {
  const plan = createPlan(true)
  plan.partners.forEach((p) => (p.retire = 60))
  const b = budget(plan)
  b.savings = [cents(125000), cents(125000)]
  b.slosh[0] = cents(35000)
  const initial = JSON.stringify(plan)
  const c = project(plan, b, 50000, 'a')!.base!.coast!
  assert.deepEqual(c.remaining, [-15000, b.slosh[1]])
  assert.equal(c.path[0].need, 40990521)
  assert.equal(c.path[180].need, 113094140)
  assert.deepEqual(
    c.scenarios.map((v) => [v.crossing, v.atStop, v.difference, v.atRetirement]),
    [
      [215, 105366505, -7727635, 207271864],
      [156, 120921743, 7827603, 237871371],
    ],
  )
  const monthly = 1.07 ** (1 / 12)
  c.scenarios.forEach(({ crossing, monthly: deposit }, i) => {
    for (const m of [crossing - 1, crossing]) {
      let value = 10000000
      for (let j = 0; j < 300; j++) value = value * monthly + (j < m ? deposit : 0)
      assert.equal(value >= 120000000 * 1.025 ** 25, m === crossing)
      assert.equal(c.path[m].eligible[i], m === crossing)
    }
  })
  assert.equal(JSON.stringify(plan), initial)
  assert.equal(project(plan, b)!.base!.coast!.scenarios[1].crossing, 215)
})
test('distinct cutoffs, zero return, mixed balances, invalid coast and insufficient time', () => {
  assert.deepEqual(minimum(18000000, [60, 120], [0, 0], 300, 0), [100000, 100000])
  assert.deepEqual(minimum(18000000, [0, 120], [5, 0], 300, 0), [0, 150000])
  assert.equal(minimum(1, [0, 0], [0, 0], 0, 0), null)
  const plan = createPlan(true)
  plan.retirement.spendCents = cents(500000)
  plan.retirement.inflation = 0
  plan.balances[0].growth = 0
  plan.balances.push({ ...plan.balances[0], id: 'second', growth: 3 })
  plan.partners[0].stop = 30
  const result = project(plan, budget(plan))!
  assert.equal(result.today, 150000000)
  assert.equal(result.future, result.today)
  assert.equal(result.base!.coast, null)
  plan.partners.forEach((v) => (v.stop = 35))
  const b = budget(plan)
  b.savings = [cents(0), cents(0)]
  const c = project(plan, b)!.base!.coast!
  assert.equal(c.scenarios[0].crossing, -1)
  assert.equal(c.required, null)
  assert.equal(c.scenarios[0].atRetirement, round(10000000 * (1 + 1.03 ** 30)))
  plan.balances[0].amountCents = cents(150000000)
  assert.equal(project(plan, b)!.base!.coast!.scenarios[0].crossing, 0)
  plan.retirement.withdrawal = 4.1
  assert.equal(project(plan, b), null)
})
test('reject invalid backups, including unsafe or fractional cents', () => {
  const p = monthlyExample()
  const data = JSON.parse(JSON.stringify(makeSnapshot(p, 42)))
  assert.equal(usd(validate(data).plan.expenses[11].amountCents), '$500.00')
  for (const amount of [-1, 0.01, 1.005, 9007199254740992, '50000']) {
    data.plan.expenses[11].amountCents = amount
    assert.throws(() => validate(data))
  }
  assert.throws(() => planSchema.parse({ ...p, schemaVersion: 0 }))
  assert.throws(() => planSchema.parse({ ...p, taxVersion: 'new' }))
  p.categories[0].name = ' savings '
  assert.throws(() => planSchema.parse(p))
  p.categories[0].name = 'Rent'
  p.expenses[0].categoryId = 'missing'
  assert.throws(() => planSchema.parse(p))
})
