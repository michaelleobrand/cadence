import { defineConfig, devices } from '@playwright/test';

// Browser tests. By default they run against a local production build (vite preview) that
// talks to the local Supabase stack. Set E2E_BASE_URL to test a hosted deployment instead,
// and VERCEL_PROTECTION_BYPASS if that deployment is behind Vercel's deployment protection
// (tests/e2e/fixtures.ts adds it, only to requests for the site itself).
const baseURL = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /guest\.spec\.ts/ },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: 'npx vite preview --host 127.0.0.1 --port 4173 --strictPort', url: baseURL, reuseExistingServer: !process.env.CI, timeout: 60_000 },
});
