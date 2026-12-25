import { build } from 'vite';

/**
 * Builds what the tests run against, once before all of them. The folder belongs to the tests, so that a test run
 * never replaces what `npm start` or a build has made. `E2E_BUILD=keep` uses the one from the run before.
 */
export default async function buildForTests(): Promise<void> {
  if (process.env.E2E_BUILD === 'keep') return;
  // Anything but "production" makes a server that belongs to one computer.
  await build({ mode: 'desktop', logLevel: 'error', build: { outDir: 'dist-test' } });
}
