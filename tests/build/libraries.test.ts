// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, afterEach, expect, it } from 'vitest';
import { areLibrariesInstalled } from '../../tools/libraries';

let project: string;

const write = (file: string, packages: Record<string, object>) =>
  writeFileSync(join(project, file), JSON.stringify({ packages }));
const want = (packages: Record<string, object>) =>
  write('package-lock.json', { '': { version: '1.0.0' }, ...packages });
const install = (packages: Record<string, object>) =>
  write('node_modules/.package-lock.json', packages);

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'haostudy-libraries-'));
  mkdirSync(join(project, 'node_modules'));
});
afterEach(() => rmSync(project, { recursive: true, force: true }));

it('accepts what npm has installed, without what belongs to another system', () => {
  want({
    'node_modules/react': { version: '19.0.0' },
    'node_modules/for-mac': { version: '1.0.0', optional: true },
  });
  install({ 'node_modules/react': { version: '19.0.0' } });
  expect(areLibrariesInstalled(project)).toBe(true);
});

it.each([
  ['another version', { 'node_modules/react': { version: '18.0.0' } }],
  ['a missing library', {}],
])('refuses %s', (_, installed) => {
  want({ 'node_modules/react': { version: '19.0.0' } });
  install(installed);
  expect(areLibrariesInstalled(project)).toBe(false);
});

// After a merge, everything else can pass with the libraries from before.
it('finds in this folder what it names; otherwise run "npm ci"', () => {
  expect(areLibrariesInstalled('.')).toBe(true);
});

it('says what to do before a command needs the first library', () => {
  for (const file of ['package.json', 'package-lock.json', 'tools']) {
    cpSync(file, join(project, file), { recursive: true });
  }
  const { status, stderr } = spawnSync(process.execPath, ['tools/cli.ts', 'health'], {
    cwd: project,
    env: { ...process.env, HAOSTUDY_DATA: join(project, 'data') },
    encoding: 'utf8',
  });
  expect(status).toBe(2);
  expect(stderr).toMatch(/^The libraries .+ are missing.+\n\n {2}npm ci\n/);
});
