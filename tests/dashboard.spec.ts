import { expect, test, type Page, type Response } from '@playwright/test'
import { mockTelemetry } from './telemetry'

const hostname = 'ntp1.time-pi.com'
const privateData =
  /\b(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b|\.home\b|\b(?:GPIO\d+|Waveshare|Raspberry Pi)\b/i

async function checkPublicSample(response: Response) {
  expect(response.status()).toBe(200)
  const body = await response.text()
  // Keep any leaked values out of test logs.
  expect(privateData.test(body)).toBe(false)
  expect(/"(?:addr|clients|lat|lon|temp|via)"\s*:/.test(body)).toBe(false)
  expect((JSON.parse(body) as { now: number }).now).toBeGreaterThan(0)
}

async function checkWidth(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth))
    .toBeLessThanOrEqual(0)
}

test('public clock, charts, setup and guide', async ({ page, isMobile }) => {
  if (process.env.TEST_STATIC === '1') await mockTelemetry(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  // Exercise copy without reading or changing the developer's clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          document.documentElement.dataset.copied = text
        },
      },
    })
  })

  await test.step('load the current clock and public readings', async () => {
    const [status, history] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/status'),
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/history'),
      page.goto('/'),
    ])
    await checkPublicSample(status)
    await checkPublicSample(history)
    await expect(page.locator('#server option:checked')).toHaveText(hostname)
    await expect(page.locator('#tiles')).toContainText('Stratum')
    await expect(page.locator('#clock-time')).toHaveText(/\d+:\d+:\d+/)
    await expect(page.locator('#plot-reception svg')).toBeVisible()
    expect(privateData.test(await page.content())).toBe(false)
    await checkWidth(page)
  })

  await test.step('switch chart range and inspect a reading', async () => {
    const range = isMobile ? '7d' : '24h'
    const button = page.locator(`.range button[data-r="${range}"]`).last()
    const [history] = await Promise.all([
      page.waitForResponse((r) => {
        const url = new URL(r.url())
        return url.pathname === '/api/history' && url.searchParams.get('range') === range
      }),
      button.click(),
    ])
    await checkPublicSample(history)
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#plot-reception:not(.loading) svg')).toBeVisible()
    await expect(page.locator('#plot-peers svg')).toBeVisible()
    const timeline = page.locator('#lock-timeline')
    await timeline.press('Home')
    await expect(timeline).toHaveAttribute('aria-valuenow', '0')
    await timeline.press('End')
    await expect(timeline).toHaveAttribute(
      'aria-valuenow',
      (await timeline.getAttribute('aria-valuemax'))!,
    )
    await checkWidth(page)
  })

  const open = page.locator('#use-this-time-server')
  const dialog = page.getByRole('dialog', { name: 'Use this time server' })
  await test.step('detect the OS, switch services and copy the right hostname', async () => {
    await open.click()
    await expect(dialog).toBeVisible()
    const os = dialog.locator('#setup-os')
    await expect(os).toHaveValue(isMobile ? 'android' : 'windows')
    await expect(os).toBeFocused()
    await expect(dialog.locator('#ntp-address')).toHaveText(hostname)
    await expect(dialog).toContainText('UDP 123')
    await os.selectOption('linux')
    await expect(dialog.locator('#ntp-chrony')).toHaveText(`server ${hostname} iburst`)
    await dialog.locator('#setup-service').selectOption('timesyncd')
    await expect(dialog.locator('#ntp-chrony')).toBeHidden()
    await expect(dialog.locator('#ntp-timesyncd')).toBeVisible()
    await dialog.locator('[data-copy="ntp-timesyncd"]').click()
    await expect(page.locator('html')).toHaveAttribute('data-copied', `NTP=${hostname}`)
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await os.selectOption('macos')
    await expect(dialog.locator('#setup-service')).toBeHidden()
    await expect(dialog.locator('[data-setup="macos"]')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(open).toBeFocused()
  })

  await test.step('follow the setup guide and find the dashboard again', async () => {
    await open.click()
    await dialog.locator('a[href="/guide/"]').click()
    await expect(page).toHaveURL(/\/guide\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('NTP setup guide')
    await expect(page.locator('#linux')).toContainText(`server ${hostname} iburst`)
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link')).toHaveAttribute(
      'href',
      '/',
    )
    expect(privateData.test(await page.content())).toBe(false)
    await checkWidth(page)
  })
  expect(errors).toEqual([])
})

test('history can render before the first clock sample', async ({ page }) => {
  test.skip(process.env.TEST_STATIC !== '1', 'Requires controlled response ordering')
  await mockTelemetry(page)
  // Hold status while the charts load. Freeze timers so the initial clock
  // must be set by the sample itself, without waiting for the next tick.
  const now = new Date('2026-01-01T12:00:00Z')
  await page.clock.install({ time: now })
  await page.clock.pauseAt(new Date(now.getTime() + 1000))
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/status?server=ntp1', async (route) => {
    await gate
    await route.fallback()
  })
  await page.goto('/?range=7d', { waitUntil: 'domcontentloaded' })
  try {
    await expect(page.locator('#plot-reception svg')).toBeVisible()
    await expect(page.locator('#clock-time')).toHaveText('--:--:--')
    await expect(page.locator('.tile.pending')).toHaveCount(8)
  } finally {
    release()
  }
  await expect(page.locator('#clock-time')).toHaveText(/\d+:\d+:\d+/)
  await expect(page.locator('.tile.pending')).toHaveCount(0)
  await expect(page.locator('#plot-peers svg')).toBeVisible()
})

test.describe('setup instructions', () => {
  test.use({ locateOnlyVisible: true })

  test('show only the selected platform and service', async ({ page }) => {
    if (process.env.TEST_STATIC === '1') await mockTelemetry(page)
    await page.goto('/')
    await page.getByRole('button', { name: /^(Use this|Set up) time server$/ }).click()
    const dialog = page.getByRole('dialog')
    const steps = dialog.locator('[data-setup]')
    for (const platform of ['windows', 'macos', 'linux', 'android', 'ios', 'chromeos', 'other']) {
      await dialog.locator('#setup-os').selectOption(platform)
      await expect(steps).toHaveCount(1)
      await expect(steps).toHaveAttribute('data-setup', platform === 'linux' ? 'chrony' : platform)
      if (platform === 'linux') {
        await dialog.locator('#setup-service').selectOption('timesyncd')
        await expect(steps).toHaveCount(1)
        await expect(steps).toHaveAttribute('data-setup', 'timesyncd')
      }
    }
  })
})

test('switch between the public NTP hostname and the default while retaining the range', async ({
  page,
}) => {
  const remote = 'ntp-01.jeffgeerling.com'
  await mockTelemetry(page)
  await page.route('**/api/status?server=' + remote, (route) => route.fulfill({ status: 503 }))
  await page.route('**/api/history?server=' + remote + '&range=24h', (route) =>
    route.fulfill({ json: { now: 86400, since: 0, step: 240, peers: {}, servo: {} } }),
  )
  await page.goto('/?server=time.jeffgeerling.com&range=24h#satellites')
  await expect(page.locator('#server')).toHaveValue(remote)
  await expect(page.locator('#count-history')).toBeHidden()
  await expect(page.locator('#telemetry-note')).toContainText('time.jeffgeerling.com')
  await expect(page.locator('#ntp-chrony')).toHaveText('server ' + remote + ' iburst')
  const statusUrl = new URL('/api/status?server=' + remote, page.url())
  await expect(page.locator('#status-link')).toHaveAttribute('href', statusUrl.href)
  await page.selectOption('#server', hostname)
  await expect(page).toHaveURL('/?server=ntp1.time-pi.com&range=24h#satellites')
  await expect(page.locator('#plot-reception svg')).toBeVisible()
})
