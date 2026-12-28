import type { Plan } from './model'
import { both } from './money'
import type { Pair } from './money'
import type { Coast, Dollars } from './projection'

// Dates are whole years from today, so partners of different ages share one axis.
export type Schedule = Pair<{ stop: number; retire: number }>
export type Milestone = keyof Schedule[number]
export type Scope = 0 | 1 | 'both'

export function scheduleOf(plan: Plan): Schedule {
  return both((i) => {
    const { stop, retire, age } = plan.partners[i]
    return { stop: (stop ?? retire!) - age!, retire: retire! - age! }
  })
}

export function withSchedule(plan: Plan, dates: Schedule | null): Plan {
  if (!dates) return plan
  return {
    ...plan,
    partners: both((i) => {
      const person = plan.partners[i]
      const { stop, retire } = dates[i]
      return {
        ...person,
        stop: person.stop == null && stop === retire ? null : person.age! + stop,
        retire: person.age! + retire,
      }
    }),
  }
}

// Moving a linked handle shifts both dates equally, preserving any stagger.
export function dateControl(plan: Plan, dates: Schedule, end: number, scope: Scope, key: Milestone) {
  const indices = scope === 'both' ? [0, 1] : [scope]
  // A blank contribution cutoff means "save until retirement". It follows
  // retirement until the user explicitly moves the stop handle away from it.
  const tied = (i: number) => key === 'retire' && plan.partners[i].stop == null
  const value = Math.max(...indices.map((i) => dates[i][key]))
  const min =
    value +
    Math.max(...indices.map((i) => (key === 'stop' || tied(i) ? 0 : dates[i].stop) - dates[i][key]))
  const max =
    value +
    Math.min(
      ...indices.map(
        (i) =>
          (key === 'stop' ? dates[i].retire : Math.min(end, 120 - plan.partners[i].age!)) -
          dates[i][key],
      ),
    )
  function move(next: number): Schedule {
    const delta = Math.max(min, Math.min(max, Math.round(next))) - value
    return both((i) => {
      if (!indices.includes(i)) return dates[i]
      const date = dates[i][key] + delta
      return tied(i) ? { stop: date, retire: date } : { ...dates[i], [key]: date }
    })
  }
  return { value, min, max, move }
}

// Keep a common end date even when the two scenarios start withdrawing in
// different months. Only the plan that's retired in a given month draws funds.
export function compareTimelines(
  baseline: Coast,
  adjusted: Coast,
  years: number,
  dollars: Dollars = 'future',
) {
  const currentGoal = baseline.path.length - 1
  const goal = adjusted.path.length - 1
  const end = Math.max(goal, currentGoal + years * 12)
  const current = baseline.timeline((end - currentGoal) / 12, dollars)
  const trial = baseline === adjusted ? current : adjusted.timeline((end - goal) / 12, dollars)
  const path = current.map((row, m) => {
    const other = trial[m]
    const spending = row.drawdown?.spending ?? other.drawdown?.spending
    return {
      m,
      planned: [row.planned[0], other.planned[1]] as const,
      spending,
      withdrawn: [row.drawdown?.withdrawn[0], other.drawdown?.withdrawn[1]] as const,
      shortfall: [row.drawdown?.shortfall[0], other.drawdown?.shortfall[1]] as const,
    }
  })
  function accessAt(m: number): ReturnType<Coast['accessAt']> {
    const a = current[m].drawdown?.accounts ?? baseline.accessAt(m, dollars)
    if (current === trial) return a
    const b = trial[m].drawdown?.accounts ?? adjusted.accessAt(m, dollars)
    return [a[0], b[1]]
  }
  const gaps = both((i) => path.find((row) => row.shortfall[i]))
  return { path, accessAt, gaps, currentGoal, goal, end, dollars }
}

export type Comparison = ReturnType<typeof compareTimelines>
