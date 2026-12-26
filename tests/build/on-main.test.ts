import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { requireOnMain } from '../../tools/release/on-main.ts';
import { git, run } from './temporary-repository.ts';

let root: string;
let project: string;

/** As the release asks Git, with the error of a command that has failed. */
const ask = (...args: string[]): string => {
  const { status, stdout, stderr } = run(project, 'git', ...args);
  if (status !== 0) throw Object.assign(new Error(stderr), { status });
  return stdout.trim();
};
const commit = (name: string): string => {
  git(project, 'commit', '--quiet', '--allow-empty', '--message', name);
  return ask('rev-parse', 'HEAD');
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'haostudy-on-main-'));
  project = join(root, 'project');
  git(root, 'init', '--quiet', '--bare', 'github');
  git(root, 'init', '--quiet', '--initial-branch=main', 'project');
  git(project, 'remote', 'add', 'origin', join(root, 'github'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

it('publishes what is on main at GitHub, also when somebody else has moved it there', () => {
  const first = commit('first');
  git(project, 'push', '--quiet', 'origin', 'main');
  const second = commit('second');
  git(project, 'push', '--quiet', 'origin', 'main');
  // What this computer remembers of GitHub is older than GitHub itself.
  git(project, 'update-ref', 'refs/remotes/origin/main', first);
  expect(() => requireOnMain(second, ask)).not.toThrow();
  expect(() => requireOnMain(first, ask)).not.toThrow();
});

it('refuses what is only on another branch, or only on this computer', () => {
  commit('first');
  git(project, 'push', '--quiet', 'origin', 'main');
  git(project, 'switch', '--quiet', '--create', 'feat/something');
  const other = commit('other');
  git(project, 'push', '--quiet', 'origin', 'feat/something');
  expect(() => requireOnMain(other, ask)).toThrow('is not on the branch "main" at GitHub');
  git(project, 'switch', '--quiet', 'main');
  expect(() => requireOnMain(commit('not pushed'), ask)).toThrow('is not on the branch "main"');
});

it('publishes nothing when GitHub cannot be asked', () => {
  const only = commit('first');
  git(project, 'push', '--quiet', 'origin', 'main');
  rmSync(join(root, 'github'), { recursive: true });
  expect(() => requireOnMain(only, ask)).toThrow('GitHub could not be asked');
});
