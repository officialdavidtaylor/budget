import { chromium } from 'playwright'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import assert from 'node:assert/strict'
import { register } from 'tsx/esm/api'
register()
const { createPlan } = await import('../src/model.ts')
const { incomes } = await import('../src/pay.ts')
const { makeSnapshot } = await import('../src/storage.ts')
const headers = Object.fromEntries(
  readFileSync('dist/_headers', 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(': ')),
)
const mime = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
}
const allowed = ['/', '/mark.svg', '/sw.js', ...readdirSync('dist/assets').map((v) => '/assets/' + v)]
const server = createServer((request, response) => {
  const file = 'dist' + (request.url === '/' ? '/index.html' : request.url)
  if (!allowed.includes(request.url) || !existsSync(file)) {
    response.writeHead(404)
    response.end()
    return
  }
  response.writeHead(200, { ...headers, 'Content-Type': mime[extname(file)] })
  response.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = process.env.BUDGET_URL || 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch()
const issues = []
const btn = (p, name) => p.getByRole('button', { name, exact: true }).first()
const click = async (p, name) => btn(p, name).click()
const see = (p, text) => p.getByText(text, { exact: true }).first().waitFor()
const field = (p, name) => p.getByLabel(name, { exact: true })
const target = (p, person, name) =>
  p.getByRole('radiogroup', { name: person + '’s 401(k)' }).getByRole('radio', { name, exact: true })
const heading = async (p, name) => p.getByRole('heading', { name, exact: true }).first().waitFor()
const saved = async (p) => see(p, 'Saved on this device')
const review = async (p) =>
  assert.equal(await p.evaluate(() => document.body.scrollWidth <= innerWidth), true)
const fixture = () => {
  const plan = createPlan()
  const [a, b] = plan.partners
  a.name = 'Alex'
  b.name = 'Sam'
  a.age = b.age = 35
  a.retire = b.retire = 60
  a.payCents = 10000000
  b.payCents = 6500000
  a.traditional.amountCents = 600000
  a.matchRate = 50
  a.ceiling = 6
  const pay = incomes(plan)
  a.other.amountCents = pay[0].takeHome - 6000000
  b.other.amountCents = pay[1].takeHome - 4200000
  const rows = plan.expenses
  rows[0].amountCents = 300000
  rows[6].amountCents = 80000
  rows[12].amountCents = 30000
  rows[11].amountCents = 50000
  return plan
}
async function context(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } })
  ctx.setDefaultTimeout(4500)
  ctx.on('page', (p) => {
    p.on('pageerror', (e) => issues.push(e.message))
    p.on('console', (e) => {
      if (e.text().includes('Content Security Policy')) issues.push(e.text())
    })
  })
  ctx.on('request', (req) => {
    const dest = new URL(req.url())
    if (dest.protocol === 'blob:') return
    if (
      dest.origin !== url ||
      !allowed.includes(dest.pathname) ||
      dest.search ||
      req.method() !== 'GET' ||
      req.postData()
    )
      issues.push('Unexpected request ' + dest.pathname)
  })
  return ctx
}
async function load(ctx) {
  const p = await ctx.newPage()
  await p.goto(url)
  await heading(p, 'Monthly overview')
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  return p
}
async function backup(p, data, replace = false) {
  if (replace) await click(p, 'Data & privacy')
  await click(p, 'Restore backup')
  await field(p, 'Backup file').setInputFiles({
    name: 'test.json',
    mimeType: 'application/json',
    buffer: Buffer.from(data),
  })
}
async function workflow(width) {
  const ctx = await context(width)
  const p = await load(ctx)
  await review(p)
  await click(p, 'Housing')
  await p.getByRole('button', { name: /^Rent/ }).first().click()
  await field(p, 'Split').selectOption('equal')
  await click(p, 'Save changes')
  await click(p, 'Retirement')
  await click(p, '+$500.00')
  assert.equal(await field(p, 'Extra per month').inputValue(), '500.00')
  await field(p, 'Funded by').selectOption('a')
  await field(p, 'Extra per month').fill('4000.01')
  await p.getByText(/short · hypothetical/).waitFor()
  await click(p, 'Reset')
  assert.equal(await field(p, 'Extra per month').inputValue(), '0.00')
  const milestones = p.getByRole('region', { name: 'Retirement milestones' })
  for (const title of ['Coast FIRE', 'Early retirement', 'Retirement goal age'])
    await heading(milestones, title)
  for (const age of ['46y 3m', '58y 3m', '65y']) await see(milestones, age)
  const bridge = p.getByRole('region', { name: 'Brokerage bridge', exact: true })
  const proposal = bridge.getByRole('region', { name: 'With extra' })
  await see(proposal, 'Bridge covered')
  const alexMax = target(p, 'Alex', 'Employee limit')
  const alexMatch = target(p, 'Alex', 'Full employer match')
  assert.equal(await alexMatch.isDisabled(), true)
  await see(p, 'Already met')
  await alexMax.check()
  await target(p, 'Sam', 'Employee limit').check()
  await milestones.getByRole('link', { name: /457\.30/ }).click()
  await see(proposal, '$457.30')
  await see(proposal, '$581,348.72')
  await see(proposal, '$457,178.19')
  await see(proposal, '$124,170.53 short')
  const cash = bridge.getByRole('checkbox')
  await cash.check()
  await see(proposal, '$1,369.46')
  await click(p, 'Reset')
  assert.equal(await cash.isChecked(), false)
  const assumptions = p.getByRole('button', { name: /Retirement assumptions/ })
  await assumptions.click()
  assert.equal(await field(p, 'Coast age').count(), 2)
  assert.equal(await field(p, 'Retirement goal age').count(), 2)
  await field(p, 'Current age').last().fill('34')
  const cutoff = field(bridge, 'Cover expenses until')
  assert.equal(await cutoff.inputValue(), 'b')
  await cutoff.selectOption('a')
  assert.equal(await cutoff.inputValue(), 'a')
  await click(p, 'Reset')
  assert.equal(await cutoff.inputValue(), 'b')
  await field(p, 'Current age').last().fill('35')
  const info = btn(p, 'About Coast age')
  const hint = p.getByRole('tooltip')
  await info.focus()
  assert.match(await hint.innerText(), /no longer need to contribute/)
  await info.press('Escape')
  await hint.waitFor({ state: 'hidden' })
  await info.hover()
  await hint.waitFor()
  await field(p, 'Account type').selectOption('taxAdvantaged')
  await assumptions.click()
  const access = p.getByRole('region', { name: 'Account access' })
  await click(access, 'Today')
  const amounts = (label) =>
    access.getByRole('row').filter({ hasText: label }).locator('td').allTextContents()
  assert.deepEqual(await amounts('Reserved'), ['Reserved', '$100,000.00', '$100,000.00'])
  const alexType = p.getByRole('combobox', { name: /^Alex adds/ })
  assert.equal(await alexType.count(), 0)
  await alexMax.check()
  assert.equal(await alexType.inputValue(), 'traditional')
  await see(p, '+$1,291.67 / mo')
  await p.getByText(/Take-home −\$889\.32/).waitFor()
  await alexType.selectOption('roth')
  await p.getByText(/Take-home −\$1,291\.67/).waitFor()
  await click(access, 'Planned coast')
  const [, current, extra] = await amounts('Available')
  assert.equal(current, extra)
  const [, held, heldExtra] = await amounts('Reserved')
  assert.notEqual(held, heldExtra)
  await click(p, '+$500.00')
  assert.notEqual((await amounts('Available'))[2], extra)
  await click(access, 'Jump to 59½')
  assert.equal(await field(access, 'Account access month').inputValue(), '294')
  assert.deepEqual(await amounts('Reserved'), ['Reserved', '$0.00', '$0.00'])
  await field(access, 'Account access month').press('ArrowLeft')
  assert.notEqual((await amounts('Reserved'))[2], '$0.00')
  await click(access, 'Goal age')
  assert.deepEqual(await amounts('Reserved'), ['Reserved', '$0.00', '$0.00'])
  await review(p)
  await click(p, 'Reset')
  assert.equal(await alexMax.isChecked(), false)
  assert.equal(await alexType.count(), 0)
  await alexMax.check()
  await click(p, 'Close simulator')
  await click(p, 'Open Coast FIRE simulator')
  assert.equal(await alexMax.isChecked(), false)
  await review(p)
  await click(p, 'Income')
  await field(p, 'Traditional 401(k)').first().click()
  await field(p, 'Traditional 401(k)').first().fill('3300')
  await click(p, 'Apply income')
  await heading(p, 'Monthly plan')
  await click(p, 'Retirement')
  await alexMatch.check()
  await see(p, '+$250.00 / mo')
  await see(p, '$6,300.00 / year')
  await see(p, '+$125.00 / month from employer')
  await see(p, 'After the full match, add $1,516.67 more per month to reach the employee limit.')
  await field(p, 'Alex adds $3,000.00 / year').waitFor()
  await alexType.selectOption('roth')
  await p.getByText(/Take-home −\$250\.00/).waitFor()
  await alexMax.check()
  assert.equal(await alexType.inputValue(), 'roth')
  await field(p, 'Alex adds $21,200.00 / year').waitFor()
  await see(p, '$24,500.00 / year')
  await see(p, '+$1,766.67 / mo')
  await see(p, '+$125.00 / month from employer')
  await review(p)
  await target(p, 'Alex', 'Current').check()
  assert.equal(await alexType.count(), 0)
  assert.equal(await p.getByText(/month from employer/).count(), 0)
  await click(p, 'Income')
  assert.equal(await field(p, 'Traditional 401(k)').first().inputValue(), '3,300.00')
  await click(p, 'Start blank')
  await heading(p, 'Household')
  for (let i = 0; i < 2; i++) {
    await field(p, 'Display name').nth(i).fill(['PrivateOne', 'PrivateTwo'][i])
    await field(p, 'Current age').nth(i).fill('35')
  }
  await click(p, 'Continue to income')
  await field(p, 'Annual salary').first().fill('100000')
  await see(p, 'Review income changes')
  await click(p, 'Overview')
  await click(p, 'Keep editing')
  assert.equal(await field(p, 'Annual salary').first().inputValue(), '100,000.00')
  await field(p, 'Pay type').last().selectOption('none')
  await review(p)
  await click(p, 'Apply income')
  await heading(p, 'Monthly plan')
  await see(p, 'Covered')
  await click(p, 'Add item')
  await field(p, 'Item name').fill('Private Annual')
  await field(p, 'Amount').fill('1000.00')
  await field(p, 'Frequency').selectOption('annual')
  await see(p, '$83.34')
  await p.getByText(/\$0.08 from rounding/).waitFor()
  await click(p.getByRole('dialog'), 'Add item')
  await click(p, 'Categories')
  await click(p, 'Add category')
  await field(p, 'Name').fill(' savings ')
  await see(p, 'This category name is already in use.')
  await field(p, 'Name').fill('Books')
  await click(p, 'Save category')
  await click(p, 'Close')
  await review(p)
  await click(p, 'Overview')
  await saved(p)
  await see(p, '$83.34')
  await ctx.setOffline(true)
  await p.reload()
  await see(p, 'PrivateOne')
  await see(p, '$83.34')
  await ctx.setOffline(false)
  await click(p, 'Data & privacy')
  await click(p, 'Download backup')
  const waiting = p.waitForEvent('download')
  await click(p.getByRole('dialog'), 'Download backup')
  const file = await waiting
  const text = readFileSync(await file.path(), 'utf8')
  assert.equal(JSON.parse(text).plan.expenses.at(-1).amountCents, 100000)
  await click(p, 'Explore an example')
  await see(p, 'Alex')
  await p.reload()
  await see(p, 'PrivateOne')
  const fresh = await context(width)
  const q = await load(fresh)
  await see(q, 'Alex')
  assert.equal(await q.getByText('PrivateOne').count(), 0)
  await backup(q, '{broken')
  await q.getByText(/Damaged or unsupported/).waitFor()
  await click(q, 'Close')
  await backup(q, text)
  await click(q, 'Confirm restore')
  await saved(q)
  await see(q, 'PrivateOne')
  await see(q, '$83.34')
  await backup(q, JSON.stringify(makeSnapshot(fixture(), 1)), true)
  await click(q, 'Replace current plan')
  await saved(q)
  for (const v of ['$8,500.00', '$2,200.00', '$1,700.00', '60.0%', '40.0%']) await see(q, v)
  await click(q, 'Housing')
  await q.getByRole('button', { name: /^Rent/ }).first().click()
  await field(q, 'Split').selectOption('equal')
  await click(q, 'Save changes')
  await see(q, '$2,500.00')
  await see(q, '$1,400.00')
  const coastPlan = fixture()
  coastPlan.balances = createPlan(true).balances
  delete coastPlan.balances[0].accountType
  coastPlan.retirement.spendCents = 400000
  coastPlan.expenses[10].amountCents = 175000
  await backup(q, JSON.stringify(makeSnapshot(coastPlan, 2)), true)
  await click(q, 'Replace current plan')
  await saved(q)
  await click(q, 'Retirement')
  await click(q, '+$500.00')
  for (const v of ['59 mo', '$409,905.21', '$1,130,941.40', '$2,072,718.64', '$2,378,713.71'])
    await see(q, v)
  await see(q, 'Unclassified')
  await q.getByRole('button', { name: /Retirement assumptions/ }).click()
  await field(q, 'Account type').selectOption('taxAdvantaged')
  await saved(q)
  await target(q, 'Alex', 'Employee limit').check()
  await q.reload()
  await heading(q, 'Monthly overview')
  await click(q, 'Retirement')
  assert.equal(await target(q, 'Alex', 'Employee limit').isChecked(), false)
  assert.equal(await field(q, 'Extra per month').inputValue(), '0.00')
  await q.getByRole('button', { name: /Retirement assumptions/ }).click()
  assert.equal(await field(q, 'Account type').inputValue(), 'taxAdvantaged')
  await fresh.close()
  const second = await load(ctx)
  await click(p, 'Household settings')
  await field(p, 'Display name').first().fill('FirstTab')
  await saved(p)
  await click(second, 'Household settings')
  await field(second, 'Display name').first().fill('StaleTab')
  await see(second, 'Export draft')
  await click(second, 'Reload current plan')
  await see(second, 'FirstTab')
  await p.evaluate(() => {
    const orig = IDBObjectStore.prototype.put
    window.restorePut = () => {
      IDBObjectStore.prototype.put = orig
    }
    IDBObjectStore.prototype.put = function (...args) {
      const result = orig.apply(this, args)
      this.transaction.abort()
      return result
    }
  })
  await field(p, 'Display name').first().fill('NoQuota')
  await see(p, 'Retry save')
  await second.reload()
  await see(second, 'FirstTab')
  await p.evaluate(() => window.restorePut())
  await click(p, 'Retry save')
  await saved(p)
  await click(p, 'Data & privacy')
  await click(p, 'Delete plan')
  await click(p, 'Delete permanently')
  await see(p, 'Start blank')
  await see(second, 'Start blank')
  await p.reload()
  await see(p, 'Start blank')
  await ctx.close()
  console.log(width, 'px workflows passed')
}
try {
  for (const w of [1440, 390]) await workflow(w)
  const ctx = await context(375)
  const p = await load(ctx)
  await p.evaluate(async () => {
    const db = await new Promise((resolve) => {
      const req = indexedDB.open('tandem-budget')
      req.onsuccess = () => resolve(req.result)
    })
    const t = db.transaction('workspace', 'readwrite')
    t.objectStore('workspace').put({ schemaVersion: -1 }, 'plan')
    await new Promise((resolve) => (t.oncomplete = resolve))
  })
  await p.reload()
  await heading(p, 'Plan recovery')
  await p.reload()
  await heading(p, 'Plan recovery')
  await ctx.close()
  assert.deepEqual(issues, [])
  console.log('Recovery and network checks passed')
} finally {
  if (issues.length) console.error(issues)
  await browser.close()
  server.close()
}
