import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budget, split } from '../src/budget'
import { annual, contributionTargets, incomes, progressive, rules, wages } from '../src/pay'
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
const rothLimit = { type: 'roth', target: 'limit' } as const
const traditionalLimit = { type: 'traditional', target: 'limit' } as const
const rothMatch = { type: 'roth', target: 'match' } as const

test('the match target combines deferrals and adds only the new match to retirement savings', () => {
  const plan = createPlan(true)
  plan.retirement.growth = 0
  const [a] = plan.partners
  a.payCents = cents(10000000)
  a.traditional = { method: 'percent', percent: 2, amountCents: null }
  a.roth.amountCents = cents(100000)
  const b = budget(plan)
  const before = structuredClone(plan)
  const match = project(plan, b, 0, 'a', [rothMatch, null])!.base!.coast!
  const limit = project(plan, b, 0, 'a', [rothLimit, null])!.base!.coast!
  const [d] = match.deferrals
  assert.equal(d.current, 300000)
  assert.equal(d.added, 300000)
  assert.equal(d.monthlyAdded, 25000)
  assert.equal(d.monthlyMatchAdded, 12500)
  assert.equal(d.maxMatch, 300000)
  assert.equal(d.room - d.matchRoom, 1850000)
  assert.equal(match.remaining[0], b.slosh[0] - 25000)
  assert.equal(match.remaining[1], b.slosh[1])
  assert.equal(match.scenarios[1].monthly - match.scenarios[0].monthly, 37500)
  const [baseline, matched] = match.accessAt(12)
  assert.equal(matched.brokerage, baseline.brokerage)
  assert.equal(matched.taxAdvantaged - baseline.taxAdvantaged, 450000)
  assert.equal(limit.deferrals[0].added, 2150000)
  assert.equal(limit.deferrals[0].monthlyMatchAdded, 12500)
  assert.equal(limit.accessAt(12)[1].taxAdvantaged - matched.taxAdvantaged, 1850000)
  assert.deepEqual(plan, before)
})

test('the match target never reduces existing savings or adds money without a match', () => {
  const plan = createPlan(true)
  const [a, b] = plan.partners
  b.matchRate = 0
  const c = project(plan, budget(plan), 0, 'a', [rothMatch, rothMatch])!.base!.coast!
  assert.equal(c.deferrals[0].maxMatch, 315000)
  assert.equal(c.deferrals[1].maxMatch, 0)
  assert.ok(c.deferrals.every((d) => !d.choice && !d.added && !d.matchRoom && d.room > 0))
  assert.deepEqual(c.scenarios[0], c.scenarios[1])
  a.traditional.amountCents = cents(0)
  a.ceiling = 7
  assert.equal(contributionTargets(a, 10000000).matchTarget, 700000)
  assert.equal(contributionTargets(a, 10000001).matchTarget, 700001)
})

test('maxing a 401(k) fills only unused employee room and uses the selected tax treatment', () => {
  const plan = createPlan(true)
  const a = plan.partners[0]
  a.traditional = { method: 'percent', percent: 5, amountCents: null }
  a.roth = { method: 'check', percent: null, amountCents: cents(5000) }
  const b = budget(plan)
  const original = structuredClone(plan)
  const baseline = project(plan, b)!.base!.coast!
  const roth = project(plan, b, 50000, 'b', [rothLimit, null])!.base!.coast!
  const trad = project(plan, b, 50000, 'b', [traditionalLimit, null])!.base!.coast!
  assert.equal(roth.deferrals[0].current, 655000)
  assert.equal(roth.deferrals[0].added, 1795000)
  assert.equal(roth.deferrals[1].added, 0)
  assert.equal(roth.remaining[1], b.slosh[1] - 50000)
  assert.equal(roth.remaining[0], monthly(b.pay[0].takeHome - 1795000) - b.planned[0])
  assert.ok(trad.remaining[0] > roth.remaining[0])
  assert.ok(trad.remaining[0] < b.slosh[0])
  assert.deepEqual(trad.scenarios, roth.scenarios)
  assert.deepEqual(trad.scenarios[0], baseline.scenarios[0])
  assert.ok(trad.scenarios[1].crossing < trad.scenarios[0].crossing)
  assert.equal(trad.path[180].need, baseline.path[180].need)
  assert.deepEqual(plan, original)
})

test('joint tax preview, exact annual maximum, increased match and different coast ages', () => {
  const plan = createPlan(true)
  plan.joint = true
  plan.retirement.growth = 0
  plan.partners[0].stop = 36
  plan.partners[1].stop = 37
  plan.partners[0].traditional.amountCents = cents(100000)
  const b = budget(plan)
  const c = project(plan, b, 50000, 'a', [traditionalLimit, rothLimit])!.base!.coast!
  const preview = structuredClone(plan)
  preview.partners[0].traditional.amountCents = cents(2450000)
  preview.partners[1].roth.amountCents = cents(1850000)
  assert.deepEqual(
    c.remaining,
    incomes(preview).map((v, i) => v.cash - b.planned[i] - c.assigned[i]),
  )
  const extra = c.accessAt(24)[1]
  assert.equal(extra.brokerage, 10000000 + (b.investments[0] + 50000) * 12 + b.investments[1] * 24)
  assert.equal(extra.taxAdvantaged, 3 * 2450000 + 315000 + 2 * 225000)
  assert.equal(extra.total, c.scenarios[1].atStop)
  assert.equal(extra.total, c.scenarios[1].atRetirement)
  assert.equal(extra.available, extra.brokerage)
  assert.equal(extra.reserved, extra.taxAdvantaged)
  assert.ok(c.path[25].balances[1] > extra.total)
})

test('401(k) room respects wages, match, annual additions, current deferrals and retirement', () => {
  const plan = createPlan(true)
  plan.expenses = []
  const [a, b] = plan.partners
  const simulate = () => project(plan, budget(plan), 0, 'a', [rothLimit, traditionalLimit])!.base!.coast!
  a.payCents = cents(2000000)
  b.traditional.amountCents = cents(2450000)
  assert.deepEqual(
    simulate().deferrals.map((d) => d.added),
    [2000000 - 60000 - 900000, 0],
  )
  a.payCents = cents(10000000)
  a.ceiling = 10
  a.matchRate = 600
  b.job = 'none'
  assert.deepEqual(
    simulate().deferrals.map((d) => d.added),
    [7200000 - 6000000 - 900000, 0],
  )
  a.ceiling = 20
  const capped = project(plan, budget(plan), 0, 'a', [rothMatch, null])!.base!.coast!.deferrals[0]
  assert.equal(capped.matchCapped, true)
  assert.equal(capped.added, capped.room)
  assert.equal(capped.limit, Math.floor(7200000 / 7))
  assert.equal(capped.maxMatch, 6 * capped.limit)
  assert.ok(capped.limit + capped.maxMatch <= 7200000)
  a.stop = a.retire = a.age
  const c = simulate()
  assert.deepEqual(
    c.deferrals.map((d) => d.choice),
    [null, null],
  )
  assert.deepEqual(c.scenarios[0], c.scenarios[1])
})

test('account access changes at the owner’s 59½ birthday, with separate HSA and shared cutoffs', () => {
  const plan = createPlan(true)
  plan.retirement.growth = 0
  const [a, b] = plan.partners
  a.stop = a.age = 59
  b.stop = b.age = 58
  const holding = plan.balances[0]
  plan.balances.push(
    { ...holding, id: '401k', owner: 'a', accountType: 'taxAdvantaged', amountCents: cents(200000) },
    { ...holding, id: 'combined', accountType: 'taxAdvantaged', amountCents: cents(300000) },
    { ...holding, id: 'hsa', owner: 'a', accountType: 'hsa', amountCents: cents(100000) },
    { ...holding, id: 'old', accountType: undefined, amountCents: cents(400000) },
  )
  const c = project(plan, budget(plan), 1000, 'a', [rothLimit, traditionalLimit])!.base!.coast!
  for (const [m, released] of [
    [5, 0],
    [6, 200000],
    [17, 200000],
    [18, 500000],
    [72, 600000],
  ]) {
    for (const v of c.accessAt(m)) {
      assert.equal(v.available, 10000000 + released)
      assert.equal(v.reserved, 600000 - released)
      assert.equal(v.unknown, 400000)
      assert.equal(v.available + v.reserved + v.unknown, v.total)
    }
  }
})

test('investments keep their own returns and types across backups and reconcile with both paths', () => {
  const plan = createPlan(true)
  plan.balances[0].growth = 3
  plan.expenses[10].accountType = 'taxAdvantaged'
  plan.partners[1].hsa.amountCents = cents(120000)
  plan.partners[1].employerHsa.amountCents = cents(60000)
  const before = project(plan, budget(plan))!.base!.coast!
  assert.equal(before.accessAt(12)[0].hsa, 0)
  plan.retirement.includeHsa = true
  const restored = validate(JSON.parse(JSON.stringify(makeSnapshot(plan, 1)))).plan
  const c = project(restored, budget(restored), 50000, 'a', [null, rothLimit])!.base!.coast!
  assert.equal(c.accessAt(12)[0].brokerage, 10300000)
  assert.equal(c.accessAt(1)[0].hsa, 15000)
  assert.equal(c.accessAt(1)[0].taxAdvantaged, 245000)
  assert.equal(c.accessAt(1)[1].brokerage - c.accessAt(1)[0].brokerage, 50000)
  for (let m = 0; m <= 360; m++) {
    c.accessAt(m).forEach((v, i) => {
      assert.equal(v.total, v.brokerage + v.taxAdvantaged + v.hsa)
      assert.equal(v.total, v.available + v.reserved)
      if (m < 294) assert.equal(v.available, v.brokerage)
      else if (m < 360) assert.equal(v.reserved, v.hsa)
      else assert.equal(v.reserved, 0)
      if (m <= c.last) assert.equal(v.total, c.path[m].balances[i])
      if (m === 360) assert.equal(v.total, c.scenarios[i].atRetirement)
    })
  }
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
