import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5190);
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: Number(process.env.E2E_WORKERS ?? 6),
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 45_000,
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'e2e', testDir: 'tests/e2e' },
    { name: 'perf', testDir: 'tests/perf', fullyParallel: false },
  ],
  webServer: {
    command: 'npx vite build && npx vite preview',
    env: { PORT: String(PORT) },
    url: baseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
