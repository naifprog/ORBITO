import { defineConfig, devices } from '@playwright/test';

// E2E runs against the production build served locally (no network needed).
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'off' },
  webServer: { command: 'npm run preview', url: 'http://127.0.0.1:4173', reuseExistingServer: true, timeout: 60_000 },
  // The 100-level campaign run (levels.spec) uses phone-390; the UI flows run on every profile.
  projects: [
    { name: 'phone-320', testIgnore: /levels\.spec/, use: { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true } },
    { name: 'phone-390', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'phone-430', testIgnore: /levels\.spec/, use: { viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true } },
    { name: 'tablet-768', testIgnore: /levels\.spec/, use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'desktop-mouse', testIgnore: /levels\.spec/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
  ],
});
