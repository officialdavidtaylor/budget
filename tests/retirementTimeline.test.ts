import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPlan } from '../src/model'
import { budget } from '../src/budget'
import { cents } from '../src/money'
import { project } from '../src/projection'
import { compareTimelines, dateControl, scheduleOf, withSchedule } from '../src/retirementTimeline'

test('linked calendar changes preserve an age difference and individual dates stay ordered', () => {
  const p = createPlan(true)
  p.partners[1].age = 32
  const saved = structuredClone(p)
  const dates = scheduleOf(p)
  assert.deepEqual(dates, [
    { stop: 15, retire: 30 },
    { stop: 18, retire: 33 },
  ])
  const linked = dateControl(p, dates, 60, 'both', 'stop')
  assert.equal(linked.min, 3)
  assert.equal(linked.max, 33)
  const moved = linked.move(14)
  assert.deepEqual(moved, [
    { stop: 11, retire: 30 },
    { stop: 14, retire: 33 },
  ])
  const personal = dateControl(p, moved, 60, 0, 'retire')
  assert.deepEqual(personal.move(-1), [
    { stop: 11, retire: 11 },
    { stop: 14, retire: 33 },
  ])
  assert.equal(personal.move(200)[0].retire, 60)
  const trial = withSchedule(p, personal.move(20))
  assert.deepEqual(
    trial.partners.map((v) => [v.stop, v.retire]),
    [
      [46, 55],
      [46, 65],
    ],
  )
  const both = dateControl(trial, scheduleOf(trial), 60, 'both', 'retire')
  assert.deepEqual(both.move(0), [
    { stop: 11, retire: 11 },
    { stop: 14, retire: 24 },
  ])
  assert.deepEqual(p, saved)
})

test('a blank cutoff follows retirement until adjusted separately', () => {
  const p = createPlan(true)
  p.partners[0].stop = null
  const linked = dateControl(p, scheduleOf(p), 60, 'both', 'retire').move(25)
  assert.deepEqual(linked, [
    { stop: 25, retire: 25 },
    { stop: 15, retire: 25 },
  ])
  const trial = withSchedule(p, linked)
  assert.equal(trial.partners[0].stop, null)
  const split = dateControl(trial, linked, 60, 0, 'stop').move(12)
  const next = withSchedule(p, split)
  assert.equal(dateControl(next, split, 60, 0, 'retire').move(18)[0].stop, 12)
})

test('compare at the same month with separate dates, balances, withdrawals and account access', () => {
  const p = createPlan(true)
  p.retirement.postRetirementGrowth = 3.5
  const b = budget(p)
  const saved = project(p, b)!.base!.coast!
  const original = saved.timeline(30)
  for (const years of [28, 32]) {
    const dates = dateControl(p, scheduleOf(p), 60, 'both', 'retire').move(years)
    const trial = project(withSchedule(p, dates), b, 50000)!.base!.coast!
    const expected = trial.timeline(60 - years)
    const comparison = compareTimelines(saved, trial, 30)
    assert.equal(comparison.end, 720)
    assert.equal(comparison.goal, years * 12)
    assert.equal(comparison.currentGoal, 360)
    for (const row of comparison.path) {
      const m = row.m
      assert.equal(row.planned[0], original[m].planned[0])
      assert.equal(row.planned[1], expected[m].planned[1])
      assert.equal(row.withdrawn[0] != null, m > 360)
      assert.equal(row.withdrawn[1] != null, m > years * 12)
      const [current, adjusted] = comparison.accessAt(m)
      assert.equal(current.total, row.planned[0])
      assert.equal(adjusted.total, row.planned[1])
    }
    if (years === 28) assert.deepEqual(comparison.path[720].planned, [68129782, 72011093])
  }
})

test('individual extra deposits stop at each funder’s date and shorten only the adjusted runway', () => {
  const p = createPlan(true)
  p.retirement.growth = p.retirement.inflation = 0
  p.retirement.spendCents = cents(100000)
  p.balances[0].amountCents = cents(1000000)
  const dates = [
    { stop: 1, retire: 27 },
    { stop: 3, retire: 28 },
  ] as const
  const b = budget(p)
  const trial = project(
    withSchedule(p, [...dates]),
    b,
    10000,
    'proportional',
    [null, null],
    {},
    {
      extraWeights: [cents(3500), cents(6500)],
      owner: 'shared',
    },
  )!.base!.coast!
  const saved = project(p, b)!.base!.coast!
  const chart = compareTimelines(saved, trial, 30)
  assert.deepEqual(trial.assigned, [3500, 6500])
  assert.deepEqual(trial.cashDelta, [3500, 6500])
  const deposits = (m: number) => chart.accessAt(m)[1].deposits.shared
  const [a, bShare] = b.investmentRows[0].parts
  assert.equal(deposits(12), 12 * 85000)
  assert.equal(deposits(36), 12 * (a + 3500) + 36 * (bShare + 6500))
  assert.equal(deposits(60), deposits(36))
  assert.equal(chart.path[336].withdrawn[1], undefined)
  assert.equal(chart.path[337].withdrawn[1], 100000)
  assert.equal(chart.path[337].withdrawn[0], undefined)
  assert.ok(chart.gaps[1]!.m < chart.end)
  assert.equal(chart.gaps[0], undefined)
  assert.deepEqual(compareTimelines(saved, saved, 30).path[720].planned[0], chart.path[720].planned[0])
})
