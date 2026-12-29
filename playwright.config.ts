import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  workers: Number(process.env.E2E_WORKERS ?? 6),
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 45_000,
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'e2e', testDir: 'tests/e2e' },
    // One after the other and without a recording, because both take more time than what is measured.
    { name: 'perf', testDir: 'tests/perf', workers: 1, use: { trace: 'off' } },
  ],
  // Every worker starts a server of its own (`tests/e2e/server.ts`).
  globalSetup: './tests/e2e/build.ts',
});
