import { appendFileSync } from 'node:fs';
import { tell, tellFailure } from './tell.ts';

/**
 * Decides whether a commit may be published, before the workflow "Deploy" gets any access to Cloudflare. Writes the
 * complete name of the commit for the next step.
 */
export interface Request {
  /** Empty for the latest commit on main. */
  commit: string;
  /** The branch from which the workflow was started. */
  startedFrom: string;
  /** The user has ticked "Publish without asking again". */
  isConfirmed: boolean;
}

/** Asks GitHub about the repository. Null when there is no such thing. */
export type AskGitHub = (path: string) => Promise<unknown>;

const SETUP = 'See docs/deployment.md, "Setting it up once".';

/** Fails with a reason in words for the user. */
export async function findCommit(request: Request, ask: AskGitHub): Promise<string> {
  if (request.startedFrom !== 'refs/heads/main') {
    throw new Error('Start this workflow from the branch "main", which has the checked versions.');
  }
  const wanted = request.commit.trim() || 'main';
  if (wanted !== 'main' && !/^[0-9a-f]{7,40}$/.test(wanted)) {
    throw new Error(`"${wanted}" is not the name of a commit, which looks like 1a2b3c4.`);
  }
  await requireApproval(request, ask);

  const found = (await ask(`/commits/${wanted}`)) as { sha: string } | null;
  if (!found) throw new Error(`There is no commit ${wanted}.`);
  const { sha } = found;
  const difference = (await ask(`/compare/main...${sha}?per_page=1`)) as { status: string } | null;
  if (!['identical', 'behind'].includes(difference?.status ?? '')) {
    throw new Error(`The commit ${wanted} is not on the branch "main".`);
  }
  await requireChecks(sha, ask);
  return sha;
}

async function requireChecks(sha: string, ask: AskGitHub): Promise<void> {
  const answer = (await ask(
    `/actions/workflows/check.yml/runs?event=push&head_sha=${sha}&per_page=1`,
  )) as { workflow_runs: { status: string; conclusion: string | null }[] } | null;
  const latest = answer?.workflow_runs[0];
  if (latest?.conclusion === 'success') return;
  const state = !latest
    ? 'have never run'
    : latest.status === 'completed'
      ? 'were not successful'
      : 'are still running';
  throw new Error(`The checks of the commit ${sha.slice(0, 7)} ${state}. See "Check" in Actions.`);
}

/**
 * GitHub asks for an approval only in public repositories, unless somebody pays. In a private one, starting the workflow
 * by hand and ticking the box has to be enough.
 */
async function requireApproval({ isConfirmed }: Request, ask: AskGitHub): Promise<void> {
  const environment = (await ask('/environments/production')) as {
    protection_rules?: { type: string }[];
    deployment_branch_policy: { custom_branch_policies: boolean } | null;
  } | null;
  const asks = environment?.protection_rules?.some(({ type }) => type === 'required_reviewers');
  // Not "Protected branches only": while no branch is protected, that allows all of them.
  if (asks && environment?.deployment_branch_policy?.custom_branch_policies) return;
  const repository = (await ask('')) as { private: boolean };
  if (!repository.private) {
    throw new Error(
      `GitHub has to ask you before anything is published, and must give the access to Cloudflare to the branch "main" only. The environment "production" needs a required reviewer, and "Selected branches and tags" with the branch "main". ${SETUP}`,
    );
  }
  if (!isConfirmed) {
    throw new Error(
      'GitHub cannot ask for an approval in this private repository. If you really want to publish, start the workflow again and tick "Publish without asking again".',
    );
  }
}

const askGitHub: AskGitHub = async (path) => {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (response.status === 404 || response.status === 422) return null;
  if (!response.ok) throw new Error(`GitHub did not answer as expected (${response.status}).`);
  return response.json();
};

if (process.argv[1] === import.meta.filename) {
  const { COMMIT = '', CONFIRMED, GITHUB_REF = '', GITHUB_OUTPUT } = process.env;
  try {
    const request = { commit: COMMIT, startedFrom: GITHUB_REF, isConfirmed: CONFIRMED === 'true' };
    const commit = await findCommit(request, askGitHub);
    tell(`The commit ${commit} may be published.`);
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `commit=${commit}\n`);
  } catch (error) {
    tellFailure(error);
  }
}
