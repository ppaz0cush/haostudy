import { describe, expect, it } from 'vitest';
import { findPassedRun } from '../../tools/release/already-checked.ts';

const question = { tree: 'same', attempt: 1, now: new Date('2026-12-29T12:00:00Z') };
const passed = {
  id: 1,
  html_url: 'https://github.com/run/1',
  event: 'push',
  conclusion: 'success',
  created_at: '2026-12-29T11:00:00Z',
  head_commit: { tree_id: 'same' },
};
const takenOver = { ...passed, id: 2, html_url: 'https://github.com/run/2' };

/** Run 2 has only taken over what another one had found. */
const answering =
  (...runs: object[]) =>
  async (path: string) => {
    if (path.includes('/check.yml/runs?')) return { workflow_runs: runs };
    const others = path.startsWith('/actions/runs/2/') ? 'skipped' : 'success';
    return { jobs: [{ conclusion: 'success' }, { conclusion: others }] };
  };

describe('the checks of a commit are not repeated', () => {
  it('when exactly the same files have passed a short time ago', async () => {
    await expect(findPassedRun(question, answering(passed))).resolves.toBe(passed.html_url);
    await expect(findPassedRun(question, answering(takenOver, passed))).resolves.toBe(
      passed.html_url,
    );
  });

  it.each([
    ['other files', { head_commit: { tree_id: 'other' } }],
    ['unknown files', { head_commit: null }],
    ['a failure', { conclusion: 'failure' }],
    ['a run that goes on', { conclusion: null }],
    ['the proposal of a stranger', { event: 'pull_request' }],
    ['a result of the day before', { created_at: '2026-12-28T11:59:00Z' }],
  ])('but they are after %s', async (_, difference) => {
    const ask = answering({ ...passed, ...difference });
    await expect(findPassedRun(question, ask)).resolves.toBeNull();
  });

  it('but they are when the result that was taken over is too old by now', async () => {
    const old = { ...passed, created_at: '2026-12-28T11:59:00Z' };
    await expect(findPassedRun(question, answering(takenOver, old))).resolves.toBeNull();
  });

  it('but they are when the same files have failed since', async () => {
    const failed = { ...passed, id: 3, conclusion: 'failure' };
    await expect(findPassedRun(question, answering(failed, passed))).resolves.toBeNull();
  });

  it('but they are when somebody starts them again, or GitHub knows no runs', async () => {
    const again = { ...question, attempt: 2 };
    await expect(findPassedRun(again, answering(passed))).resolves.toBeNull();
    await expect(findPassedRun(question, async () => null)).resolves.toBeNull();
  });
});
