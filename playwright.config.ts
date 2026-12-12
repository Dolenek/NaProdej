import { defineConfig } from '@playwright/test'

const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4183'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 2,
  reporter: 'list',
  use: {
    baseURL,
    actionTimeout: 10_000,
    screenshot: 'only-on-failure',
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'npm start',
        env: { PORT: '4183', BIND_ADDRESS: '127.0.0.1', STUN_URLS: '' },
        url: baseURL + '/healthz',
        timeout: 30_000,
      },
})
