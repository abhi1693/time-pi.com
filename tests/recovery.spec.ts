import { expect, test, type Page } from '@playwright/test'
import { mockTelemetry } from './telemetry'

test.skip(process.env.TEST_STATIC !== '1', 'Requires controlled clock and connection changes')

const start = new Date('2026-01-01T12:00:00Z')

async function openClock(page: Page) {
  await mockTelemetry(page, () => start.getTime() + 1000)
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 1000))
  await page.goto('/')
  const clock = page.locator('#clock-time')
  const chart = page.locator('#plot-reception svg')
  await expect(clock).toHaveText(/\d+:\d+:\d+/)
  await expect(chart).toBeVisible()
  return { clock, chart, badge: page.locator('#status-text'), note: page.locator('#clock-sub') }
}

test('the server clock keeps ticking when the device corrects its time', async ({ page }) => {
  const { clock, note } = await openClock(page)
  const expected = await page.evaluate(() =>
    new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' }).format(Date.now() + 1000),
  )
  await page.clock.setSystemTime(new Date(start.getTime() + 5000))
  await page.clock.runFor(1100)
  await expect(clock).toHaveText(expected)
  await expect(note).toContainText('4000 ms ahead')
  const help = page.getByRole('button', { name: 'About your clock comparison' })
  await help.focus()
  await expect(page.getByRole('tooltip')).toContainText('round trip')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toBeHidden()
})

test('a hung request cannot keep an old lock or replace a newer sample', async ({ page }) => {
  const { clock, badge } = await openClock(page)
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let calls = 0
  await page.route('**/api/status?*', async (route) => {
    if (++calls === 1) await gate
    await route.fulfill({ status: 503 })
  })
  try {
    await page.clock.runFor(5000)
    await expect.poll(() => calls).toBe(1)
    await page.clock.runFor(12000)
    await expect(clock).toHaveText('--:--:--')
    await expect(badge).toHaveText('Status unavailable')
    await page.unroute('**/api/status?*')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(clock).toHaveText(/\d+:\d+:\d+/)
    await expect(badge).toHaveText('Locked to GNSS')
  } finally {
    release()
  }
  await page.clock.runFor(1000)
  await expect(badge).toHaveText('Locked to GNSS')
})

test('failed history refresh retains only the selected range and recovers online', async ({ page }) => {
  const { chart } = await openClock(page)
  const warning = page.locator('#history-warning')
  await page.route('**/api/history?*', (route) => route.fulfill({ status: 503 }))
  await page.clock.fastForward(61000)
  await expect(warning).toContainText('Last chart update')
  await expect(page.locator('#satellite-warning')).toContainText('Last chart update')
  await expect(chart).toBeVisible()
  await page
    .getByRole('group', { name: 'History range' })
    .last()
    .getByRole('button', { name: '24h' })
    .click()
  await expect(page.locator('#plot-reception')).toContainText('History unavailable')
  await expect(chart).toHaveCount(0)
  await page.unroute('**/api/history?*')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(chart).toBeVisible()
  await expect(warning).toBeHidden()
  await expect(page.locator('#history-link')).toHaveAttribute('href', /range=24h/)
})

test('a sustained status outage keeps the normal history cadence', async ({ page }) => {
  const { clock, badge } = await openClock(page)
  let refreshes = 0
  await page.route('**/api/history?*', (route) => {
    refreshes++
    return route.fallback()
  })
  await page.route('**/api/status?*', (route) => route.fulfill({ status: 503 }))
  await page.clock.runFor(35000)
  await expect(clock).toHaveText('--:--:--')
  await expect(badge).toHaveText('Status unavailable')
  expect(refreshes).toBe(0)
})
