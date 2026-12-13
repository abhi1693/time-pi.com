import { defineConfig, devices } from '@playwright/test'

const staticExport = process.env.TEST_STATIC === '1'
const staticURL = 'http://127.0.0.1:4173'

export default defineConfig({
  webServer: staticExport
    ? {
        command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory out',
        url: staticURL,
      }
    : undefined,
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: staticExport ? 2 : 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: staticExport ? staticURL : process.env.TEST_BASE_URL || 'http://localhost:3000',
    browserName: 'chromium',
    locale: 'en-US',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], colorScheme: 'light' } },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, colorScheme: 'dark' },
    },
  ],
})
