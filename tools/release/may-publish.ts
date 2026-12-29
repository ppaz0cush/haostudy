import { appendFileSync } from 'node:fs';
import { askGitHub, type AskGitHub } from './github.ts';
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
  /** Nobody has started it: "Check" has passed on main. */
  isAutomatic: boolean;
}

/** Fails with a reason in words for the user. Null when nothing has to be done, because a newer commit will be published. */
export async function findCommit(request: Request, ask: AskGitHub): Promise<string | null> {
  if (request.startedFrom !== 'refs/heads/main') {
    throw new Error('Start this workflow from the branch "main", which has the checked versions.');
  }
  const wanted = request.commit.trim() || 'main';
  if (wanted !== 'main' && !/^[0-9a-f]{7,40}$/.test(wanted)) {
    throw new Error(`"${wanted}" is not the name of a commit, which looks like 1a2b3c4.`);
  }
  await requireProtection(ask);

  const found = (await ask(`/commits/${wanted}`)) as { sha: string } | null;
  if (!found) throw new Error(`There is no commit ${wanted}.`);
  const { sha } = found;
  const difference = (await ask(`/compare/main...${sha}?per_page=1`)) as { status: string } | null;
  if (!['identical', 'behind'].includes(difference?.status ?? '')) {
    throw new Error(`The commit ${wanted} is not on the branch "main".`);
  }
  // The checks of an earlier commit can end after those of a later one, and would bring the website back to it.
  if (request.isAutomatic && difference?.status !== 'identical') return null;
  await requireChecks(sha, ask);
  return sha;
}

async function requireChecks(sha: string, ask: AskGitHub): Promise<void> {
  const answer = (await ask(
    `/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=${sha}&per_page=1`,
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

/** In a public repository, only the settings of GitHub keep the access to Cloudflare away from other branches. */
async function requireProtection(ask: AskGitHub): Promise<void> {
  const environment = (await ask('/environments/production')) as {
    deployment_branch_policy: { custom_branch_policies: boolean } | null;
  } | null;
  // Not "Protected branches only": without a protected branch of the old kind, that allows all of them.
  if (environment?.deployment_branch_policy?.custom_branch_policies) return;
  const repository = (await ask('')) as { private: boolean };
  if (repository.private) return;
  throw new Error(
    'GitHub must give the access to Cloudflare to the branch "main" only. The environment "production" needs "Selected branches and tags" with the branch "main". See docs/deployment-setup.md.',
  );
}

if (process.argv[1] === import.meta.filename) {
  const { COMMIT = '', IS_AUTOMATIC, GITHUB_REF = '', GITHUB_OUTPUT } = process.env;
  try {
    const request = {
      commit: COMMIT,
      startedFrom: GITHUB_REF,
      isAutomatic: IS_AUTOMATIC === 'true',
    };
    const commit = await findCommit(request, askGitHub);
    tell(
      commit
        ? `The commit ${commit} may be published.`
        : 'Nothing to do: "main" has a newer commit, which is published when its checks have passed.',
    );
    if (commit && GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `commit=${commit}\n`);
  } catch (error) {
    tellFailure(error);
  }
}
