import { execFileSync } from 'node:child_process';

/**
 * Builds what the tests run against, once before all of them. The folder belongs to the tests, so that a test run
 * never replaces what `npm start` or a build has made. `E2E_BUILD=keep` uses the one from the run before.
 */
export default function buildForTests(): void {
  if (process.env.E2E_BUILD === 'keep') return;
  // In a process of its own, because building leaves a gigabyte behind that the tests would keep until they end.
  // Any mode but "production" makes a server that belongs to one computer.
  const options = ['--mode', 'desktop', '--outDir', 'dist-test', '--logLevel', 'error'];
  execFileSync('npx', ['vite', 'build', ...options], { stdio: 'inherit' });
}
