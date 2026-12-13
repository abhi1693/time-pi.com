import type { Page } from '@playwright/test'

const windows = { '1h': 3600, '24h': 86400, '7d': 604800, '30d': 2592000 }
const peer = 'time.example.org'

export async function mockTelemetry(page: Page, nowMs = Date.now, status: Record<string, unknown> = {}) {
  await page.route('**/api/status?server=ntp1', (route) =>
    route.fulfill({
      json: {
        now: nowMs() / 1000,
        status: 'ok',
        status_text: 'Locked to GNSS',
        pulse_age: 0.5,
        chrony: { stratum: 1, ref: 'PPS', leap: 'Normal' },
        servo: { sys: { age: 1, state: 2, offset: 1e-7 } },
        gnss: { seen: 6, used: 5, fix: 3 },
        sats: Array.from({ length: 6 }, (_, i) => ({ g: 0, ss: 30, u: i < 5 })),
        sources: [{ name: 'gpsd', ok: true }],
        stats: {
          ...Object.fromEntries(Object.keys(windows).map((w) => [w, { minutes: 10, avail: 1 }])),
          days: [],
        },
        peers: [{ name: peer, mode: '^', state: '?', reach: '377', poll: 6, offset: 0.002 }],
        comparisons: [peer],
        ...status,
      },
    }),
  )
  await page.route('**/api/history?server=ntp1&range=*', (route) => {
    const range = new URL(route.request().url()).searchParams.get('range') as keyof typeof windows
    const now = Math.floor(nowMs() / 60000) * 60
    const step = Math.max(60, windows[range] / 60)
    const times = Array.from({ length: 60 }, (_, i) => now - (60 - i) * step)
    return route.fulfill({
      json: {
        now,
        since: now - windows[range],
        step,
        comparisons: [peer],
        peers: { [peer]: times.map((t, i) => [t, 0.002 + i * 0.00001]) },
        reception: times.map((t, i) => [t, 6 + (i % 2), 5, 1, 1, 1]),
        servo: { sys: times.map((t) => [t, 1e-7, 0, 2e-7]) },
      },
    })
  })
}
