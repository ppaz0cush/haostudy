import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as repository from './temporary-repository.ts';

const ROOT = join(import.meta.dirname, '../..');
let folder: string;

const run = (command: string, ...args: string[]) => repository.run(folder, command, ...args);
const git = (...args: string[]) => repository.git(folder, ...args);
function commit(name: string) {
  writeFileSync(join(folder, name), '');
  git('add', '--all');
  return git('commit', '--quiet', '--message', name);
}

/** The real hooks, and the real way to switch them on, with other checks. */
function installWithCheck(check: string, checkOfDocuments = check): void {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    scripts: { prepare: string };
  };
  cpSync(join(ROOT, '.githooks'), join(folder, '.githooks'), {
    recursive: true,
    verbatimSymlinks: true,
  });
  writeFileSync(
    join(folder, 'package.json'),
    JSON.stringify({
      scripts: { 'check:quick': check, 'check:docs': checkOfDocuments, prepare: scripts.prepare },
    }),
  );
  expect(run('npm', 'run', 'prepare').status).toBe(0);
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'haostudy-hooks-'));
  git('init', '--quiet', '--initial-branch=main');
});
afterEach(() => rmSync(folder, { recursive: true }));

describe('the check before every commit', () => {
  it('refuses the commit when something is wrong, and says what', () => {
    installWithCheck('echo A wrong type && exit 1');
    const { status, stderr } = commit('a.ts');
    expect(status).toBe(1);
    expect(stderr).toMatch(/A wrong type\n\nNothing was committed, because .* failed\.\n$/);
    expect(git('rev-parse', 'HEAD').status).not.toBe(0);
  });

  it('says nothing when everything is fine', () => {
    installWithCheck('echo Fine');
    expect(commit('a.ts')).toMatchObject({ status: 0, stdout: '', stderr: '' });
  });

  it('is short when nothing but documents has changed', () => {
    installWithCheck('test ! -e notes.md', 'true');
    expect(commit('start.ts').status).toBe(0);
    expect(commit('notes.md').status).toBe(0);
    expect(commit('a.ts').status).toBe(1);
  });

  it('refuses a merge of two changes that do not fit together', () => {
    installWithCheck('test ! -e a.ts || test ! -e b.ts');
    commit('start.ts');
    git('switch', '--quiet', '--create', 'other');
    expect(commit('a.ts').status).toBe(0);
    git('switch', '--quiet', 'main');
    expect(commit('b.ts').status).toBe(0);
    expect(git('merge', 'other').stderr).toContain('Nothing was committed');
  });

  it('refuses the marks of a conflict that were only corrected in the folder', () => {
    installWithCheck('echo Fine');
    writeFileSync(join(folder, 'a.ts'), '<<<<<<< HEAD\n');
    git('add', '--all');
    writeFileSync(join(folder, 'a.ts'), '');
    expect(git('commit', '--message', 'Merge').stderr).toMatch(
      /^a\.ts:1: leftover conflict marker\n\nNothing was committed/,
    );
  });

  it('leaves the repository alone that a copy without Git happens to be in', () => {
    const outer = folder;
    folder = join(outer, 'copy');
    mkdirSync(folder);
    installWithCheck('exit 1');
    folder = outer;
    expect(git('config', 'core.hooksPath').stdout).toBe('');
  });
});
