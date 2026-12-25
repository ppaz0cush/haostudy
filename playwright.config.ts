import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5190);
/** A folder of its own, so that a test run never replaces what `npm start` or a build has made. */
const OPTIONS = '--outDir dist-test --bypass-lock';
const baseURL = `http://localhost:${PORT}`;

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
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'e2e', testDir: 'tests/e2e' },
    { name: 'perf', testDir: 'tests/perf', fullyParallel: false },
  ],
  webServer: {
    // Vite allows only one server per project, although this one has its own folder and port. The tests
    // could not run while the app does, and the app could not start while they run.
    command: `npx vite build ${OPTIONS} && npx vite preview ${OPTIONS}`,
    env: { PORT: String(PORT) },
    url: baseURL,
    // Whoever names a port means the server there. Otherwise it may belong to another worktree.
    reuseExistingServer: process.env.E2E_PORT !== undefined,
    timeout: 120_000,
  },
});
