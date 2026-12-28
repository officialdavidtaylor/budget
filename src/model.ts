import { z } from 'zod'
import { both, cents } from './money'
import type { Pair } from './money'

const amount = z.int().nonnegative().transform(cents).nullable()
const percent = z.number().min(0).max(100).nullable()
const growth = z.number().gt(-100).max(1000).nullable()
const age = z.int().min(0).max(120).nullable()
const id = z.string().trim().min(1).max(100)
const name = z.string().max(64)
const owner = z.enum(['a', 'b', 'shared'])
export const accountTypes = { brokerage: 'Brokerage', taxAdvantaged: '401(k) / IRA', hsa: 'HSA' }
const accountType = z.enum(['brokerage', 'taxAdvantaged', 'hsa'])
const entry = z
  .strictObject({ method: z.enum(['annual', 'check', 'percent']), amountCents: amount, percent })
  .refine((v) => (v.method === 'percent' ? v.amountCents === null : v.percent === null))
const partner = z
  .strictObject({
    id: z.enum(['a', 'b']),
    name,
    age,
    retire: age,
    stop: age,
    job: z.enum(['salary', 'hourly', 'none']),
    payCents: amount,
    hours: z.number().min(0).max(168).nullable(),
    weeks: z.number().min(0).max(52).nullable(),
    checks: z.literal([12, 24, 26, 52]),
    insurance: entry,
    other: entry,
    traditional: entry,
    roth: entry,
    hsa: entry,
    employerHsa: entry,
    familyHsa: z.boolean(),
    matchRate: z.number().min(0).max(1000).nullable(),
    ceiling: percent,
  })
  .refine((p) => [p.insurance, p.other, p.employerHsa].every((e) => e.method !== 'percent'))
const category = z.strictObject({
  id,
  name: name.trim().min(1),
  invest: z.boolean(),
  archived: z.boolean(),
  color: z.int().min(0).max(11),
})
const expense = z.strictObject({
  id,
  name,
  amountCents: amount,
  categoryId: id,
  cadence: z.enum(['monthly', 'annual']),
  split: z.enum(['equal', 'proportional', 'a', 'b']),
  starter: z.boolean(),
  accountType: accountType.optional(),
  owner: owner.optional(),
})
const balance = z.strictObject({
  id,
  name,
  owner,
  amountCents: amount,
  growth,
  // Older plans have no access information. Keep those balances separate until classified.
  accountType: accountType.optional(),
})
export const planSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    taxVersion: z.literal('ca-w2-2026.1'),
    joint: z.boolean(),
    resident: z.boolean(),
    partners: z.tuple([partner, partner]),
    categories: z.array(category).min(1),
    expenses: z.array(expense),
    balances: z.array(balance),
    retirement: z.strictObject({
      spendCents: amount,
      inflation: growth,
      growth,
      postRetirementGrowth: growth.optional(),
      withdrawal: z.number().positive().max(4).nullable(),
      includeHsa: z.boolean(),
      jointPercentA: z.int().min(0).max(100).optional(),
      spendingPercentA: z.int().min(0).max(100).optional(),
    }),
  })
  .refine((p) => {
    const active = new Set(p.categories.filter((c) => !c.archived).map((c) => c.id))
    return (
      p.partners[0].id === 'a' &&
      p.partners[1].id === 'b' &&
      active.size > 0 &&
      [p.categories, p.expenses, p.balances].every(
        (list) => new Set(list.map((item) => item.id)).size === list.length,
      ) &&
      new Set(p.categories.map((c) => c.name.toLowerCase())).size === p.categories.length &&
      p.expenses.every((e) => active.has(e.categoryId))
    )
  })
export type Plan = z.infer<typeof planSchema>
export type Person = z.infer<typeof partner>
export type Category = z.infer<typeof category>
export type Expense = z.infer<typeof expense>
export type Entry = z.infer<typeof entry>
export type Balance = z.infer<typeof balance>
export type Owner = Balance['owner']
export const owners = ['a', 'b', 'shared'] as const
export const ownerNames = (names: Pair<string>) => ({ a: names[0], b: names[1], shared: 'Joint' })
export const investmentOwner = (item: Expense): Owner =>
  item.owner ?? (item.split === 'a' || item.split === 'b' ? item.split : 'shared')
export const labels = (p: Plan): Pair<string> =>
  both((i) => p.partners[i].name.trim() || 'Partner ' + (i ? 'B' : 'A'))
export const splitNames = (p: Plan) => ({
  proportional: 'Proportional',
  equal: 'Equal',
  a: labels(p)[0] + ' only',
  b: labels(p)[1] + ' only',
})
export const newId = () => crypto.randomUUID()
const annual = (n?: number): Entry => ({
  method: 'annual',
  amountCents: n == null ? null : cents(n * 100),
  percent: null,
})
const groups = [
  'Housing',
  'Transport',
  'Groceries',
  'Dining & dates',
  'Travel',
  'Investing',
  'Savings',
  'Debt payments',
  'Other',
]
const rows: [number, string, Expense['split'], number?, boolean?][] = [
  [0, 'Rent', 'proportional', 2600],
  [0, 'Utilities', 'proportional', 150],
  [0, 'Internet', 'equal', 50],
  [1, 'Vehicle A', 'a', 300],
  [1, 'Vehicle B', 'b', 200],
  [1, 'Car insurance', 'proportional', 1800, true],
  [2, 'Groceries', 'equal', 750],
  [3, 'Restaurants', 'equal', 300],
  [3, 'Dates', 'equal', 150],
  [4, 'Vacations', 'proportional', 4800, true],
  [5, 'Brokerage', 'proportional', 750],
  [6, 'Emergency fund', 'proportional', 500],
  [7, 'Student loan', 'a'],
]
export function createPlan(example = false): Plan {
  const categories = groups.map((name, color) => ({
    name,
    color,
    id: 'group' + color,
    archived: false,
    invest: color === 5,
  }))
  return {
    schemaVersion: 1,
    taxVersion: 'ca-w2-2026.1',
    joint: false,
    resident: true,
    partners: both((i) => ({
      id: i ? 'b' : 'a',
      name: example ? (i ? 'Sam' : 'Alex') : '',
      age: example ? 35 : null,
      retire: 65,
      stop: example ? 50 : null,
      job: 'salary',
      payCents: example ? cents(i ? 7500000 : 10500000) : null,
      hours: 40,
      weeks: 52,
      checks: 26,
      insurance: annual(example ? 1200 : undefined),
      other: annual(),
      traditional: annual(example ? (i ? 6000 : 9000) : undefined),
      roth: annual(),
      hsa: annual(),
      employerHsa: annual(),
      matchRate: example ? 50 : null,
      ceiling: example ? 6 : null,
      familyHsa: false,
    })),
    categories,
    expenses: rows.map(([group, name, split, value, year], i) => ({
      id: 'line' + i,
      categoryId: categories[group].id,
      name,
      split,
      amountCents: example && value ? cents(value * 100) : null,
      cadence: year ? 'annual' : 'monthly',
      starter: true,
    })),
    balances: example
      ? [
          {
            id: 'joint',
            name: 'Joint investments',
            accountType: 'brokerage',
            owner: 'shared',
            amountCents: cents(10000000),
            growth: null,
          },
        ]
      : [],
    retirement: {
      spendCents: example ? cents(400000) : null,
      inflation: 2.5,
      growth: 7,
      withdrawal: 4,
      includeHsa: false,
    },
  }
}
