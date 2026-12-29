import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { askGitHub, type AskGitHub } from './github.ts';
import { tell } from './tell.ts';

/**
 * Finds out whether "Check" has already passed with exactly the same files. That is so when a branch that was up to date
 * comes to main: everything would run a second time, and the user would wait for the same answer.
 */
export interface Question {
  /** What Git calls the content of all files together, the workflow and the tests included. */
  tree: string;
  /** Above 1 when somebody has started the run again, who wants to see everything run. */
  attempt: number;
  now: Date;
}

interface Run {
  id: number;
  html_url: string;
  event: string;
  conclusion: string | null;
  created_at: string;
  head_commit: { tree_id: string } | null;
}

/** Later, the same files can give another answer: a new vulnerability is known, or the computers at GitHub have changed. */
const VALID_FOR = 24 * 60 * 60 * 1000;

/** The address of the run that has passed, or null when everything has to run. */
export async function findPassedRun(question: Question, ask: AskGitHub): Promise<string | null> {
  if (question.attempt > 1) return null;
  // Only a push: what a foreign repository proposes also has runs here, with a workflow that it can change.
  const answer = (await ask('/actions/workflows/check.yml/runs?event=push&per_page=100')) as {
    workflow_runs: Run[];
  } | null;
  const sameFiles = (answer?.workflow_runs ?? []).filter(
    ({ event, created_at, head_commit }) =>
      event === 'push' &&
      head_commit?.tree_id === question.tree &&
      question.now.getTime() - Date.parse(created_at) < VALID_FOR,
  );
  // GitHub names the newest first.
  for (const { id, conclusion, html_url } of sameFiles) {
    if (conclusion === 'failure') return null;
    if (conclusion === 'success' && (await hasRunEverything(id, ask))) return html_url;
  }
  return null;
}

/** A run that has only taken over a result proves nothing itself: otherwise a result would never become too old. */
async function hasRunEverything(run: number, ask: AskGitHub): Promise<boolean> {
  const answer = (await ask(`/actions/runs/${run}/jobs?per_page=100`)) as {
    jobs: { conclusion: string | null }[];
  } | null;
  const jobs = answer?.jobs ?? [];
  return jobs.length > 0 && jobs.every(({ conclusion }) => conclusion === 'success');
}

if (process.argv[1] === import.meta.filename) {
  const { GITHUB_RUN_ATTEMPT, GITHUB_OUTPUT } = process.env;
  try {
    const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { encoding: 'utf8' }).trim();
    const question = { tree, attempt: Number(GITHUB_RUN_ATTEMPT), now: new Date() };
    const run = await findPassedRun(question, askGitHub);
    tell(run ? `Exactly these files have passed already: ${run}` : 'Everything has to run.');
    if (run && GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, 'passed=true\n');
  } catch (error) {
    // Without an answer everything runs, which is never wrong.
    tell(`Everything has to run, because GitHub could not be asked: ${(error as Error).message}`);
  }
}
