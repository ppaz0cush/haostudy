import { createBuilder } from 'vite';

/**
 * Builds what the tests run against, once before all of them. The folder belongs to the tests, so that a test run
 * never replaces what `npm start` or a build has made. `E2E_BUILD=keep` uses the one from the run before.
 */
export default async function buildForTests(): Promise<void> {
  if (process.env.E2E_BUILD === 'keep') return;
  // Anything but "production" makes a server that belongs to one computer.
  const builder = await createBuilder({
    mode: 'desktop',
    logLevel: 'error',
    build: { outDir: 'dist-test' },
  });
  // Vite's `build` would make the app only, without the server.
  await builder.buildApp();
}
