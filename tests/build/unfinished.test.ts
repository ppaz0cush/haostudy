// @vitest-environment node
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, it, onTestFinished } from 'vitest';

const command = `
  const { removeAtTheEnd } = await import(process.argv[1]);
  removeAtTheEnd(process.argv[2]);
  console.log('working');
  setInterval(() => {}, 1000);
`;

it.each([
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
] as const)('leaves no copy of the knowledge behind after %s', async (signal, expected) => {
  const copy = mkdtempSync(join(tmpdir(), 'haostudy-unfinished-'));
  onTestFinished(() => rmSync(copy, { recursive: true, force: true }));
  const tool = pathToFileURL(resolve('tools/unfinished.ts')).href;
  const running = spawn(process.execPath, ['--input-type=module', '-e', command, tool, copy]);
  await once(running.stdout, 'data');
  running.kill(signal);
  const [code] = (await once(running, 'exit')) as [number | null];
  expect(code).toBe(expected);
  expect(existsSync(copy)).toBe(false);
});
