import { expect, test, type Page } from '@playwright/test'
import { mockTelemetry } from './telemetry'

test.skip(process.env.TEST_STATIC !== '1', 'Requires controlled clock and connection changes')

const start = new Date('2026-01-01T12:00:00Z')

async function openClock(page: Page) {
  // Keep elapsed time on both sides of the request in sync. A frozen
  // server during fastForward would simulate a Chrony step and reset history.
  let serverTime = start.getTime() + 1000
  await mockTelemetry(page, () => serverTime)
  async function advance(ms: number, skipTimers = false) {
    serverTime += ms
    if (skipTimers) await page.clock.fastForward(ms)
    else await page.clock.runFor(ms)
  }
  await page.clock.install({ time: start })
  await page.clock.pauseAt(new Date(start.getTime() + 1000))
  await page.goto('/')
  const clock = page.locator('#clock-time')
  const chart = page.locator('#plot-reception svg')
  await expect(clock).toHaveText(/\d+:\d+:\d+/)
  await expect(chart).toBeVisible()
  return { advance, clock, chart, badge: page.locator('#status-text'), note: page.locator('#clock-sub') }
}

test('the server clock keeps ticking when the device corrects its time', async ({ page }) => {
  const { advance, clock, note } = await openClock(page)
  const expected = await page.evaluate(() =>
    new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' }).format(Date.now() + 1000),
  )
  await page.clock.setSystemTime(new Date(start.getTime() + 5000))
  await advance(1100)
  await expect(clock).toHaveText(expected)
  await expect(note).toContainText('4000 ms ahead')
  const help = page.getByRole('button', { name: 'About your clock comparison' })
  await help.focus()
  await expect(page.getByRole('tooltip')).toContainText('round trip')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toBeHidden()
})

test('a hung request cannot keep an old lock or replace a newer sample', async ({ page }) => {
  const { advance, clock, badge } = await openClock(page)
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
    await advance(5000)
    await expect.poll(() => calls).toBe(1)
    await advance(12000)
    await expect(clock).toHaveText('--:--:--')
    await expect(badge).toHaveText('Status unavailable')
    await page.unroute('**/api/status?*')
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(clock).toHaveText(/\d+:\d+:\d+/)
    await expect(badge).toHaveText('Locked to GNSS')
  } finally {
    release()
  }
  await advance(1000)
  await expect(badge).toHaveText('Locked to GNSS')
})

test('failed history refresh retains only the selected range and recovers online', async ({ page }) => {
  const { advance, chart } = await openClock(page)
  const warning = page.locator('#history-warning')
  await page.route('**/api/history?*', (route) => route.fulfill({ status: 503 }))
  await advance(61000, true)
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
  const { advance, clock, badge } = await openClock(page)
  let refreshes = 0
  await page.route('**/api/history?*', (route) => {
    refreshes++
    return route.fallback()
  })
  await page.route('**/api/status?*', (route) => route.fulfill({ status: 503 }))
  await advance(35000)
  await expect(clock).toHaveText('--:--:--')
  await expect(badge).toHaveText('Status unavailable')
  expect(refreshes).toBe(0)
})

test('stratum one without fresh PPS shows the age of the last correction', async ({ page }) => {
  const now = start.getTime() / 1000
  await mockTelemetry(page, () => now * 1000, {
    status: 'warn',
    status_text: 'Holdover',
    pulse_age: 38,
    chrony: { stratum: 1, ref: 'PPS', ref_time: now - 43, leap: 'Normal' },
    gnss: { seen: 1, used: 0, fix: 1 },
  })
  await page.goto('/')
  const tile = page.locator('#tiles .tile').filter({ hasText: 'Stratum' })
  await expect(tile.locator('.value')).toHaveText('1')
  await expect(tile).toContainText('Holdover · 43s')
  await mockTelemetry(page, () => now * 1000, {
    status: 'warn',
    status_text: 'Network NTP fallback',
    pulse_age: null,
    chrony: { stratum: 2, ref: 'Network', ref_time: now - 15, leap: 'Normal' },
  })
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(tile.locator('.value')).toHaveText('2')
  await expect(tile).toContainText('ref Network')
  await expect(page.locator('#sync-note')).toContainText('using network NTP')
})
