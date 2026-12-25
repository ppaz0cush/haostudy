import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BUILD } from '../../src/shared/config/build-info.ts';
import { readBuild } from '../../vite.config.ts';

let folder: string;

const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@localhost', ...args], {
    cwd: folder,
    encoding: 'utf8',
  }).trim();

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'haostudy-build-'));
  git('init', '--quiet');
  git('commit', '--quiet', '--allow-empty', '--message', 'First');
});
afterEach(() => rmSync(folder, { recursive: true }));

describe('the version of the running app', () => {
  it('is the commit it was built from', () => {
    const { commit, builtAt } = readBuild(folder);
    expect(commit).toBe(git('rev-parse', '--short', 'HEAD'));
    expect(new Date(builtAt).toISOString()).toBe(builtAt);
  });

  it('says when it contains changes that are in no commit', () => {
    writeFileSync(join(folder, 'new.ts'), '');
    expect(readBuild(folder).commit).toMatch(/^[0-9a-f]{7,} with uncommitted changes$/);
  });

  it('is unknown in a copy without Git, also when that is inside of another repository', () => {
    const copy = join(folder, 'copy');
    mkdirSync(copy);
    expect(readBuild(copy).commit).toBe('unknown, built without Git');
  });

  it('is known to the code of the app', () => {
    expect(BUILD.commit).not.toBe('');
    expect(Date.now() - Date.parse(BUILD.builtAt)).toBeLessThan(3_600_000);
  });
});
