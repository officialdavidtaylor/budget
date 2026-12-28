import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlan } from '../src/model'
import { budget } from '../src/budget'
import { cents, round } from '../src/money'
import { project } from '../src/projection'

const traditionalLimit = { type: 'traditional', target: 'limit' } as const
const rothLimit = { type: 'roth', target: 'limit' } as const

test('coast, spending replacement and retirement goal use distinct dates', () => {
  const p = createPlan(true)
  const before = structuredClone(p)
  const projection = project(p, budget(p), 0, 'proportional', [traditionalLimit, rothLimit])!
  const c = projection.base!.coast!
  assert.deepEqual(
    c.scenarios.map((v) => [v.crossing, v.early?.month]),
    [
      [135, 279],
      [51, 165],
    ],
  )
  assert.equal(projection.horizon, 360)
  assert.equal(c.last, 180)
  for (const [i, v] of c.scenarios.entries()) {
    const { month, income, expenses } = v.early!
    const contribution = i ? 75000 + 45000 + (2 * 2450000) / 12 : 245000
    let assets = 10000000
    for (let m = 0; m <= month; m++) {
      const spend = 400000 * 1.025 ** (m / 12)
      const withdrawal = (assets * 0.04) / 12
      assert.equal(withdrawal >= spend, m === month)
      if (m === month) {
        assert.equal(expenses, round(spend))
        assert.equal(income, round(withdrawal))
      }
      assets = assets * 1.07 ** (1 / 12) + contribution
    }
  }
  assert.deepEqual(p, before)
})

test('monthly increase covers exactly the projected bridge, including inflation and returns', () => {
  const p = createPlan(true)
  const b = budget(p)
  const simulate = (cash: boolean) =>
    project(p, b, 0, 'proportional', [rothLimit, traditionalLimit], { cash })!.base!.coast!
  const [current, extra] = simulate(false).scenarios
  assert.equal(current.early!.coverage!.additional, 0)
  assert.equal(current.early!.length, 15)
  assert.equal(extra.early!.coverage!.additional, 45730)
  for (const cash of [false, true]) {
    const early = simulate(cash).scenarios[1].early!
    const { additional, required, gap } = early.coverage!
    assert.equal(early.length, 129)
    assert.equal(gap, required - early.brokerage)
    assert.equal(additional, cash ? 136946 : 45730)
    // Independently replay deposits and beginning-of-month payments. Check
    // that one cent less per month would run out before 59½.
    for (const delta of [-1, 0]) {
      let balance = 10000000
      for (let m = 0; m < early.month; m++)
        balance = balance * 1.07 ** (1 / 12) + 75000 + additional! + delta
      for (let m = early.month; m < 294; m++) {
        balance -= 400000 * 1.025 ** (m / 12)
        if (!cash) balance *= 1.07 ** (1 / 12)
      }
      assert.equal(balance >= 0, delta === 0)
    }
  }
})

function simplePlan() {
  const p = createPlan(true)
  p.expenses = []
  p.retirement.inflation = p.retirement.growth = 0
  p.retirement.spendCents = cents(100000)
  for (const person of p.partners) {
    person.age = 59
    person.stop = 60
    person.traditional.amountCents = cents(120000)
    person.matchRate = 0
  }
  p.balances[0].accountType = 'taxAdvantaged'
  p.balances[0].amountCents = cents(29940000)
  return p
}

test('only brokerage covers the bridge, with extra deposits counted once and partial years exact', () => {
  const p = simplePlan()
  const holding = p.balances[0]
  holding.amountCents = cents(29930000)
  p.balances.push({ ...holding, id: 'cash', accountType: 'brokerage', amountCents: cents(10000) })
  const [now, extra] = project(p, budget(p), 2500, 'a')!.base!.coast!.scenarios
  assert.deepEqual(now.early, {
    month: 3,
    expenses: 100000,
    income: 100000,
    length: 3,
    brokerage: 10000,
    coverage: { required: 300000, gap: 290000, additional: 96667 },
  })
  assert.equal(extra.early!.month, 3)
  assert.equal(extra.early!.brokerage, 17500)
  assert.equal(extra.early!.coverage!.additional, 94167)
  for (const type of ['hsa', 'taxAdvantaged', undefined] as const) {
    p.balances[1].accountType = type
    const early = project(p, budget(p))!.base!.coast!.scenarios[0].early!
    assert.equal(early.brokerage, 0)
    assert.equal(early.coverage!.additional, 100000)
  }
})

test('different ages, no time to invest, exact 59½ and unreachable goals', () => {
  const p = simplePlan()
  p.partners[1].age = 58
  p.balances[0].amountCents = cents(29880000)
  const check = (until?: 'a' | 'b') =>
    project(p, budget(p), 0, 'a', [null, null], { until })!.base!.coast!.scenarios[0].early
  assert.equal(check()!.length, 12)
  assert.equal(check('a')!.month, 6)
  assert.deepEqual(check('a')!.coverage, { required: 0, gap: 0, additional: 0 })
  p.balances[0].amountCents = cents(30000000)
  assert.equal(check()!.month, 0)
  assert.equal(check()!.coverage!.gap, 1800000)
  assert.equal(check()!.coverage!.additional, null)
  p.balances[0].amountCents = cents(0)
  assert.equal(check(), null)
})

test('a goal before 59½ still needs funding past the goal, with each holding grown at its own rate', () => {
  const p = simplePlan()
  for (const person of p.partners) {
    person.age = 57
    person.stop = 57
    person.retire = 58
  }
  const holding = p.balances[0]
  holding.amountCents = cents(29760000 - 110000)
  p.balances.push({
    ...holding,
    id: 'brokerage',
    accountType: 'brokerage',
    amountCents: cents(100000),
    growth: 10,
  })
  const projection = project(p, budget(p))!
  const c = projection.base!.coast!
  const early = c.scenarios[0].early!
  assert.equal(early.month, projection.horizon)
  assert.equal(early.brokerage, 110000)
  assert.equal(early.length, 18)
  assert.equal(early.coverage!.required, 1800000)
  assert.equal(early.coverage!.additional, 140834)
  assert.equal(c.last, 0)
  // The spending estimate can display as equal to the withdrawal to the
  // nearest cent without meeting the threshold before rounding.
  holding.amountCents = cents(holding.amountCents! - 1)
  assert.equal(project(p, budget(p))!.base!.coast!.scenarios[0].early, null)
})

test('the monthly amount follows the selected funder and stops at individual goal dates', () => {
  const p = simplePlan()
  p.partners[0].stop = p.partners[0].retire = 59
  p.balances[0].amountCents = cents(29970000)
  const check = (funder: 'a' | 'b' | 'proportional') =>
    project(p, budget(p), 0, funder)!.base!.coast!.scenarios[0].early!
  assert.equal(check('a').month, 3)
  assert.equal(check('a').coverage!.additional, null)
  assert.equal(check('b').coverage!.additional, 100000)
  const shared = check('proportional').coverage!.additional!
  assert.ok(shared > 100000)
  const [a, b] = budget(p).basis
  for (const n of [shared - 1, shared])
    assert.equal(n - Math.round((n * a) / (a + b)) >= 100000, n === shared)
})
