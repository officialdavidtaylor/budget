import { chromium } from 'playwright'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const browser = await chromium.launch()
try {
  for (const width of [1440, 390, 1024]) {
    const p = await browser.newPage({ viewport: { width, height: 1000 } })
    p.on('pageerror', (e) => console.log(e.message))
    await p.goto(process.env.BUDGET_URL || 'http://localhost:5173')
    await p.waitForSelector('h1', { timeout: 5000 })
    if (process.argv[2]) await p.getByRole('navigation').getByText(process.argv[2]).click()
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: join(tmpdir(), 'tandem-' + width + '.png'), fullPage: true })
    console.log(width, await p.evaluate(() => document.body.scrollWidth))
    await p.close()
  }
} finally {
  await browser.close()
}
