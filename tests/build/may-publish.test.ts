import { describe, expect, it } from 'vitest';
import type { AskGitHub } from '../../tools/release/github.ts';
import { findCommit } from '../../tools/release/may-publish.ts';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const request = { commit: SHA.slice(0, 7), startedFrom: 'refs/heads/main', isAutomatic: false };
const PROTECTED = {
  deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
};

interface Answers {
  difference?: string;
  runs?: { status: string; conclusion: string | null }[];
  environment?: object | null;
  isPrivate?: boolean;
  commit?: { sha: string } | null;
}

/** Answers as GitHub does for a public repository in which everything is set up, unless told otherwise. */
const github =
  ({
    difference = 'behind',
    runs = [{ status: 'completed', conclusion: 'success' }],
    environment = PROTECTED,
    isPrivate = false,
    commit = { sha: SHA },
  }: Answers = {}): AskGitHub =>
  async (path) => {
    if (path === '') return { private: isPrivate };
    if (path === '/environments/production') return environment;
    if (/^\/commits\/(0123456\w*|main)$/.test(path)) return commit;
    if (path.startsWith(`/compare/main...${SHA}`)) return { status: difference };
    if (
      path.includes('/check.yml/runs') &&
      path.includes(`event=push&branch=main&head_sha=${SHA}`)
    ) {
      return { workflow_runs: runs };
    }
    throw new Error(`Unexpected question: ${path}`);
  };

describe('a commit may be published', () => {
  it('when it is on main and its checks have passed', async () => {
    await expect(findCommit(request, github())).resolves.toBe(SHA);
    await expect(findCommit({ ...request, commit: ' ' }, github())).resolves.toBe(SHA);
  });

  it('but not when it is on another branch, or unknown', async () => {
    for (const difference of ['ahead', 'diverged']) {
      await expect(findCommit(request, github({ difference }))).rejects.toThrow(
        'not on the branch',
      );
    }
    await expect(findCommit(request, github({ commit: null }))).rejects.toThrow('no commit');
    await expect(findCommit({ ...request, commit: '../..' }, github())).rejects.toThrow(
      'not the name',
    );
  });

  it('but not without checks that have passed', async () => {
    const failed = [{ status: 'completed', conclusion: 'failure' }];
    const running = [{ status: 'in_progress', conclusion: null }];
    await expect(findCommit(request, github({ runs: failed }))).rejects.toThrow('not successful');
    await expect(findCommit(request, github({ runs: running }))).rejects.toThrow('still running');
    await expect(findCommit(request, github({ runs: [] }))).rejects.toThrow('never run');
  });

  it('but not with the workflow of another branch', async () => {
    const other = { ...request, startedFrom: 'refs/heads/try' };
    await expect(findCommit(other, github())).rejects.toThrow('Start this workflow from');
  });

  it('by itself only as long as it is the newest, because the website would go back otherwise', async () => {
    const automatic = { ...request, commit: SHA, isAutomatic: true };
    await expect(findCommit(automatic, github({ difference: 'identical' }))).resolves.toBe(SHA);
    await expect(findCommit(automatic, github({ difference: 'behind' }))).resolves.toBeNull();
  });

  it('but not when other branches of a public repository get the access as well', async () => {
    const incomplete = [
      null,
      { deployment_branch_policy: null },
      // "Protected branches only" allows every branch as long as none is protected.
      { deployment_branch_policy: { protected_branches: true, custom_branch_policies: false } },
    ];
    for (const environment of incomplete) {
      await expect(findCommit(request, github({ environment }))).rejects.toThrow('"main" only');
      await expect(findCommit(request, github({ environment, isPrivate: true }))).resolves.toBe(
        SHA,
      );
    }
  });
});
