import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlan, planSchema } from '../src/model'
import { makeSnapshot, validate } from '../src/storage'
import { currentAccounts } from '../src/contributions'
import { retirementSplits } from '../src/independence'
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

test('drawdown starts at the later retirement, stops deposits and caps each plan at zero', () => {
  const p = simplePlan()
  p.partners[0].retire = 60
  p.partners[1].stop = 61
  const projection = project(p, budget(p), 5000, 'b')!
  const c = projection.base!.coast!
  const H = projection.horizon
  const rows = c.timeline(30)
  assert.equal(H, 72)
  assert.equal(rows.length, H + 361)
  assert.deepEqual(rows.slice(0, H + 1), c.path)
  assert.deepEqual(rows[H].planned, [30300000, 30420000])
  assert.deepEqual(rows[H + 1].planned, [30200000, 30320000])
  assert.deepEqual(rows[H + 303].planned, [0, 120000])
  assert.deepEqual(rows[H + 304].drawdown!.withdrawn, [0, 100000])
  assert.deepEqual(rows[H + 305].drawdown!.withdrawn, [0, 20000])
  assert.deepEqual(rows.at(-1)!.planned, [0, 0])
  assert.deepEqual(rows.at(-1)!.drawdown!.withdrawn, [0, 0])
  const initial = c.accessAt(H)
  for (const row of rows.slice(H + 1)) {
    row.drawdown!.accounts.forEach((v, i) => {
      assert.deepEqual(v.deposits, initial[i].deposits)
      assert.equal(v.total, row.planned[i])
      assert.equal(v.balances.a + v.balances.b + v.balances.shared, v.total)
      assert.equal(v.available + v.reserved + v.unknown, v.total)
    })
  }
  assert.deepEqual(c.timeline(0), c.path)
  assert.deepEqual(c.timeline(10), rows.slice(0, H + 121))
})

test('drawdown inflates spending from today and compounds after each payment without rounding', () => {
  const p = createPlan(true)
  const before = structuredClone(p)
  const rows = project(p, budget(p), 50000)!.base!.coast!.timeline(30)
  const balances = [10000000, 10000000]
  const factor = 1.07 ** (1 / 12)
  for (let m = 0; m < 720; m++) {
    const spending = m < 360 ? 0 : 400000 * 1.025 ** (m / 12)
    const row = rows[m + 1]
    if (m >= 360) {
      assert.equal(row.drawdown!.spending, round(spending))
      assert.deepEqual(row.drawdown!.withdrawn, [round(spending), round(spending)])
    }
    for (const i of [0, 1]) {
      const deposit = m < 180 ? 245000 + i * 50000 : 0
      balances[i] = (balances[i] - spending) * factor + deposit
      assert.equal(row.planned[i], round(balances[i]))
    }
  }
  assert.deepEqual(p, before)
})

test('the post-retirement return replaces all rates only after both partners retire', () => {
  const p = createPlan(true)
  p.partners[0].retire = 60
  p.balances[0].growth = 10
  const simulate = () => {
    const restored = validate(JSON.parse(JSON.stringify(makeSnapshot(p, 1)))).plan
    return project(restored, budget(restored), 50000)!.base!.coast!
  }
  const original = simulate()
  const horizon = 360
  for (const percent of [0, 3.5, -2]) {
    p.retirement.postRetirementGrowth = percent
    const c = simulate()
    assert.deepEqual(c.path, original.path)
    assert.deepEqual(c.scenarios, original.scenarios)
    const rows = c.timeline(1)
    for (const i of [0, 1] as const) {
      // Replay the two accumulation rates and the new, common drawdown rate.
      let deposits = 0
      for (let m = 0; m < horizon; m++)
        deposits = deposits * 1.07 ** (1 / 12) + (m < 180 ? 245000 + i * 50000 : 0)
      let balance = 10000000 * 1.1 ** 30 + deposits
      for (let m = horizon; m < horizon + 12; m++) {
        balance = (balance - 400000 * 1.025 ** (m / 12)) * (1 + percent / 100) ** (1 / 12)
        assert.equal(rows[m + 1].planned[i], round(balance))
      }
    }
  }
  p.retirement.postRetirementGrowth = null
  assert.deepEqual(simulate().timeline(1), original.timeline(1))
  p.retirement.postRetirementGrowth = -100
  assert.throws(simulate)
})

test('retiring today draws proportionally, respects account returns and waits for access', () => {
  const p = simplePlan()
  for (const person of p.partners) person.retire = person.stop = person.age
  p.partners[0].age = p.partners[0].retire = p.partners[0].stop = 65
  const joint = p.balances[0]
  joint.amountCents = cents(200000)
  p.balances.push(
    { ...joint, id: 'cash', owner: 'a', accountType: 'brokerage', amountCents: cents(75000) },
    { ...joint, id: 'stock', owner: 'a', amountCents: cents(225000), growth: 12 },
    { ...joint, id: 'hsa', owner: 'b', accountType: 'hsa' },
    { ...joint, id: 'unknown', accountType: undefined },
  )
  const rows = project(p, budget(p))!.base!.coast!.timeline(10)
  const at = (m: number) => rows[m].drawdown!.accounts[0]
  assert.equal(at(1).brokerage, 50000)
  assert.equal(at(1).balances.a, 50000 + round(150000 * 1.12 ** (1 / 12)))
  assert.equal(at(1).reserved, 400000)
  assert.equal(rows[5].drawdown!.withdrawn[0], 0)
  assert.equal(rows[6].drawdown!.withdrawn[0], 0)
  assert.equal(at(6).available, 200000)
  assert.equal(rows[7].drawdown!.withdrawn[0], 100000)
  assert.equal(at(8).available, 0)
  assert.equal(at(72).available, 200000)
  assert.equal(at(73).hsa, 100000)
  assert.equal(at(120).total, at(120).unknown)
  assert.equal(at(120).total, 200000)
})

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

test('current contributions count each deposit once by receiving account, independent of funding', () => {
  const p = createPlan(true)
  const [a, b] = p.partners
  a.roth.amountCents = cents(120000)
  b.hsa.amountCents = cents(120000)
  b.employerHsa.amountCents = cents(60000)
  const row = p.expenses[10]
  p.expenses.push(
    { ...row, id: 'sam', split: 'a', owner: 'b', amountCents: cents(12345) },
    { ...row, id: 'alex', split: 'b', owner: 'a', amountCents: cents(5000) },
    { ...row, id: 'shared', split: 'equal', amountCents: cents(501) },
  )
  p.balances.push(
    { ...p.balances[0], id: 'a', owner: 'a', amountCents: cents(20000) },
    { ...p.balances[0], id: 'b', owner: 'b', amountCents: cents(50000) },
  )
  const accounts = () => currentAccounts(p, budget(p))
  assert.deepEqual(
    accounts().rows.map((row) => [row.owner, row.balance, row.monthly]),
    [
      ['a', 20000, 116250],
      ['b', 50000, 81095],
      ['shared', 10000000, 75501],
    ],
  )
  p.retirement.includeHsa = true
  assert.equal(accounts().rows[1].monthly, 96095)
  assert.equal(accounts().monthly, budget(p).savings[0] + budget(p).savings[1])
  assert.equal(accounts().balance, 10070000)
  const before = budget(p)
  row.owner = 'a'
  assert.deepEqual(budget(p).slosh, before.slosh)
  assert.equal(accounts().rows[2].monthly, 501)
  assert.equal(accounts().rows[0].monthly, 191250)
  const restored = validate(JSON.parse(JSON.stringify(makeSnapshot(p, 1)))).plan
  assert.deepEqual(currentAccounts(restored, budget(restored)), accounts())
  assert.throws(() => planSchema.parse({ ...p, expenses: [{ ...row, owner: 'invalid' }] }))
})

test('each funder stops independently, even for joint and other-owner deposits', () => {
  const p = createPlan(true)
  const [a, b] = p.partners
  a.stop = 36
  b.stop = 37
  p.retirement.growth = 0
  p.balances[0].growth = 10
  const item = p.expenses[10]
  item.split = 'equal'
  const other = { ...item, id: 'other', owner: 'b', split: 'a', amountCents: cents(12345) } as const
  p.expenses.push(other)
  const original = structuredClone(p)
  const base = budget(p)
  const c = project(
    p,
    base,
    50000,
    'b',
    [traditionalLimit, null],
    {},
    {
      owner: 'a',
      investments: { [item.id]: 50001, other: 0 },
    },
  )!.base!.coast!
  assert.deepEqual(c.cashDelta, [-12499 - 12345, -12500 + 50000])
  assert.deepEqual(c.scenarios[0].monthlyByOwner, { a: 101250, b: 81095, shared: 75000 })
  assert.deepEqual(c.scenarios[1].monthlyByOwner, { a: 280417, b: 68750, shared: 50001 })
  assert.equal(c.remaining[1], base.slosh[1] - 37500)
  assert.deepEqual(c.accessAt(0)[0].deposits, { a: 0, b: 0, shared: 0 })
  const [current, adjusted] = c.accessAt(24)
  assert.deepEqual(current.deposits, { a: 101250 * 12, b: 68750 * 24 + 12345 * 12, shared: 37500 * 36 })
  assert.deepEqual(adjusted.deposits, {
    a: 2450000 + 315000 + 50000 * 24,
    b: 68750 * 24,
    shared: 25001 * 12 + 25000 * 24,
  })
  assert.equal(adjusted.balances.shared, 12100000 + adjusted.deposits.shared)
  for (let m = 0; m < c.path.length; m++) {
    c.accessAt(m).forEach((v, i) => {
      assert.equal(v.deposits.a + v.deposits.b + v.deposits.shared, v.contributed)
      assert.equal(v.balances.a + v.balances.b + v.balances.shared, v.total)
      assert.equal(v.total, c.path[m].planned[i])
      if (m >= 24) assert.deepEqual(v.deposits, i ? adjusted.deposits : current.deposits)
    })
  }
  assert.deepEqual(p, original)
})

test('fractional 401(k) averages preserve exact joint deposits and full year totals', () => {
  const p = createPlan(true)
  const simulation = project(p, budget(p), 0, 'proportional', [traditionalLimit, rothLimit])!.base!
    .coast!
  const first = simulation.accessAt(1)[1]
  assert.deepEqual(simulation.scenarios[1].monthlyByOwner, first.deposits)
  assert.equal(first.contributed, simulation.scenarios[1].monthly)
  assert.equal(first.deposits.shared, 75000)
  assert.equal(first.deposits.a + first.deposits.b + first.deposits.shared, first.contributed)
  assert.deepEqual(simulation.accessAt(12)[1].deposits, {
    a: 2450000 + 315000,
    b: 2450000 + 225000,
    shared: 75000 * 12,
  })
})

test('reassigning contributions can change owner shares without changing the monthly total', () => {
  const p = createPlan(true)
  p.partners[0].stop = p.partners[0].age
  p.partners[1].hsa.amountCents = cents(120000)
  p.retirement.includeHsa = true
  const b = budget(p)
  const c = project(
    p,
    b,
    50000,
    'a',
    [null, null],
    {},
    {
      owner: 'b',
      investments: { [p.expenses[10].id]: 25000 },
    },
  )!.base!.coast!
  const [current, adjusted] = c.scenarios
  assert.equal(current.monthly, adjusted.monthly)
  assert.deepEqual(current.monthlyByOwner, { a: 101250, b: 78750, shared: 75000 })
  assert.deepEqual(adjusted.monthlyByOwner, { a: 101250, b: 128750, shared: 25000 })
  assert.equal(c.accessAt(1)[1].deposits.b, 78750)
  for (const scenario of [current, adjusted]) {
    const { a, b, shared } = scenario.monthlyByOwner
    assert.equal(a + b + shared, scenario.monthly)
  }
})

test('the receiving owner sets access and blank end ages use retirement', () => {
  const p = simplePlan()
  const [a, b] = p.partners
  a.stop = b.stop = null
  b.age = 58
  const item = {
    ...createPlan(true).expenses[10],
    accountType: 'taxAdvantaged',
    split: 'a',
    owner: 'b',
  } as const
  p.expenses = [item]
  const c = project(p, budget(p))!.base!.coast!
  assert.deepEqual(c.months, [72, 84])
  assert.equal(c.accessAt(6)[0].available, 60000)
  assert.equal(c.accessAt(6)[0].deposits.b, 6 * 85000)
  assert.equal(c.accessAt(18)[0].reserved, 0)
  p.expenses[0].owner = 'a'
  const moved = project(p, budget(p))!.base!.coast!
  assert.equal(moved.accessAt(6)[0].available, 6 * 85000)
  assert.equal(c.accessAt(6)[0].total, moved.accessAt(6)[0].total)
})

test('independent retirement splits joint assets and spending separately, conserving every cent', () => {
  const p = createPlan(true)
  const run = () => project(p, budget(p), 50000, 'a', [null, null], {}, { owner: 'shared' })!
  const before = run()
  const c = before.base!.coast!
  assert.deepEqual(retirementSplits(p), { joint: [50, 50], spending: [50, 50] })
  assert.deepEqual(
    c.independent(0).map((v) => v.readyMonth),
    [298, 353],
  )
  assert.deepEqual(
    c.independent(1).map((v) => v.readyMonth),
    [263, 310],
  )
  assert.deepEqual(
    c.independent(0).map((v) => v.goal.joint),
    [70249320, 70249319],
  )
  p.retirement.jointPercentA = 60
  const joint = run().base!.coast!.independent(0)
  assert.deepEqual(
    joint.map((v) => v.readyMonth),
    [275, null],
  )
  assert.deepEqual(
    joint.map((v) => v.spending),
    [200000, 200000],
  )
  p.retirement.spendingPercentA = 55
  const after = run()
  const changed = after.base!.coast!
  assert.deepEqual(changed.scenarios, c.scenarios)
  assert.deepEqual(
    changed.independent(0).map((v) => v.readyMonth),
    [301, 356],
  )
  assert.deepEqual(
    changed.independent(0).map((v) => v.spending),
    [220000, 180000],
  )
  for (const i of [0, 1] as const) {
    const [a, b] = changed.independent(i).map((v) => v.goal)
    const { balances, total } = changed.accessAt(after.horizon)[i]
    assert.equal(a.own, balances.a)
    assert.equal(b.own, balances.b)
    assert.equal(a.joint, round(balances.shared * 0.6))
    assert.equal(a.joint + b.joint, balances.shared)
    assert.equal(a.total + b.total, total)
    assert.equal(a.target + b.target, after.future)
  }
  const restored = validate(JSON.parse(JSON.stringify(makeSnapshot(p, 1)))).plan
  assert.deepEqual(retirementSplits(restored), { joint: [60, 40], spending: [55, 45] })
  for (const value of [-1, 100.1, 50.5]) {
    for (const key of ['jointPercentA', 'spendingPercentA'])
      assert.throws(() => planSchema.parse({ ...p, retirement: { ...p.retirement, [key]: value } }))
  }
})

test('personal access uses only allocated money and checks each release date, even after the goal', () => {
  const p = simplePlan()
  for (const person of p.partners) person.stop = person.age
  const joint = p.balances[0]
  joint.amountCents = cents(30000000)
  const run = () => project(p, budget(p))!.base!.coast!.independent(0)
  const dates = () => run().map((v) => [v.fundedMonth, v.readyMonth])
  assert.deepEqual(dates(), [
    [0, 6],
    [0, 6],
  ])
  // Only A has enough brokerage cash for the first six months.
  p.balances.push({
    ...joint,
    id: 'cash',
    accountType: 'brokerage',
    owner: 'a',
    amountCents: cents(300000),
  })
  assert.deepEqual(dates(), [
    [0, 0],
    [0, 6],
  ])
  p.balances[1].amountCents = cents(299999)
  assert.deepEqual(dates(), [
    [0, 1],
    [0, 6],
  ])
  joint.accountType = 'hsa'
  assert.deepEqual(dates(), [
    [0, 67],
    [0, 72],
  ])
  p.balances.push({
    ...joint,
    id: 'ira',
    accountType: 'taxAdvantaged',
    owner: 'a',
    amountCents: cents(3300000),
  })
  assert.deepEqual(dates(), [
    [0, 1],
    [0, 72],
  ])
  for (const person of p.partners) person.retire = 60
  assert.deepEqual(dates(), [
    [0, 1],
    [0, null],
  ])
  joint.accountType = undefined
  assert.deepEqual(dates(), [
    [null, null],
    [null, null],
  ])
  assert.equal(run()[1].goal.hasUnknown, true)
  assert.equal(run()[1].goal.total, 15000000)
})

test('joint access uses the younger age, and full ownership does not transfer personal accounts', () => {
  const p = simplePlan()
  p.partners[1].age = 58
  for (const person of p.partners) person.stop = person.age
  p.balances[0].amountCents = cents(30000000)
  const run = () => project(p, budget(p))!.base!.coast!.independent(0)
  assert.deepEqual(
    run().map((v) => v.readyMonth),
    [18, 18],
  )
  p.retirement.jointPercentA = 0
  p.balances.push({ ...p.balances[0], id: 'own', owner: 'a', amountCents: cents(15000000) })
  assert.deepEqual(
    run().map((v) => v.readyMonth),
    [6, 18],
  )
  p.retirement.spendingPercentA = 100
  assert.deepEqual(
    run().map((v) => v.readyMonth),
    [null, 0],
  )
  assert.deepEqual(
    run().map((v) => v.goal.total),
    [15000000, 30000000],
  )
})

test('personal estimates honor scheduled funding cutoffs and use the recipient of adjusted deposits', () => {
  const p = simplePlan()
  const [a, b] = p.partners
  a.stop = a.age
  b.stop = 60
  p.balances[0].accountType = 'brokerage'
  const run = () => project(p, budget(p), 2500, 'b', [null, null], {}, { owner: 'a' })!.base!.coast!
  assert.deepEqual(
    run()
      .independent(0)
      .map((v) => v.readyMonth),
    [null, 3],
  )
  assert.deepEqual(
    run()
      .independent(1)
      .map((v) => v.readyMonth),
    [12, 3],
  )
  assert.deepEqual(
    run()
      .independent(1)
      .map((v) => v.goal.own),
    [30000, 120000],
  )
  b.stop = b.age
  assert.deepEqual(
    run()
      .independent(1)
      .map((v) => v.readyMonth),
    [null, null],
  )
  // An odd cent of spending must not change the underlying percentage target.
  p.retirement.spendCents = cents(100001)
  p.balances[0].amountCents = cents(30000300)
  a.retire = b.retire = 59
  assert.deepEqual(
    run()
      .independent(0)
      .map((v) => v.readyMonth),
    [0, 0],
  )
})
