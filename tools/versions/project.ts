import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Refusal } from '../command.ts';
import { run } from './run.ts';

/** What is committed there has passed the checks. Everything else in the project may be half finished. */
const FINISHED = 'refs/heads/main';

const git = (folder: string, ...words: string[]) =>
  run(folder, 'git', '--no-optional-locks', ...words);

const succeeds = (work: Promise<unknown>): Promise<boolean> =>
  work.then(
    () => true,
    () => false,
  );

/** The commit of the newest finished version. */
export async function readNewest(project: string): Promise<string> {
  const commit = await git(
    project,
    'rev-parse',
    '--verify',
    '--quiet',
    `${FINISHED}^{commit}`,
  ).catch(() => {
    throw new Refusal(`${project} has no branch “main”, or Git cannot read it.`);
  });
  const canStart = await succeeds(
    git(project, 'cat-file', '-e', `${commit}:tools/versions/start.ts`),
  );
  if (canStart) return commit;
  throw new Refusal(
    `The branch “main” in ${project} is still a version that cannot run on its own. The present one has to be merged into it first.`,
  );
}

/** What somebody is doing in the project at the moment, in a few words. Null when it is just as on “main”. */
export async function describeWork(project: string): Promise<string | null> {
  const branch = await git(project, 'symbolic-ref', '--short', '--quiet', 'HEAD').catch(() => null);
  const isUnderWay = async (name: string) =>
    existsSync(resolve(project, await git(project, 'rev-parse', '--git-path', name)));
  const isMerging =
    (await isUnderWay('MERGE_HEAD')) ||
    (await isUnderWay('rebase-merge')) ||
    (await isUnderWay('rebase-apply'));
  const work = [
    ...(branch === 'main' ? [] : [branch === null ? 'no branch' : `branch “${branch}”`]),
    ...(isMerging ? ['a merge that is not finished'] : []),
    ...((await git(project, 'status', '--porcelain')) === '' ? [] : ['uncommitted changes']),
  ];
  return work.length > 0 ? work.join(', ') : null;
}

/** What the user gets with a newer version, in the words of the commits. Null when it has nothing that the present one lacks. */
export async function readNews(project: string, from: string, to: string): Promise<News[] | null> {
  const subjects = await git(project, 'log', '--no-merges', '--format=%s', `${from}..${to}`);
  if (subjects === '') return null;
  return subjects.split('\n').flatMap((subject) => {
    const [, kind, text] = /^(feat|fix)(?:\([^)]*\))?!?: (.+)$/.exec(subject) ?? [];
    return kind && text ? [{ kind: kind as News['kind'], text }] : [];
  });
}

export interface News {
  kind: 'feat' | 'fix';
  text: string;
}

/** Whether two versions store the same, so that either can open what the other has written. */
export const storeTheSame = (folder: string, one: string, other: string): Promise<boolean> =>
  succeeds(
    git(
      folder,
      'diff',
      '--quiet',
      one,
      other,
      '--',
      'server/migrations',
      'src/contract/migrations.ts',
    ),
  );

export const readDate = (folder: string, commit: string): Promise<string> =>
  git(folder, 'show', '--no-patch', '--format=%cI', commit);

/** Copies exactly what was committed, whatever the folder of the project looks like. */
export async function copyCommit(project: string, commit: string, target: string): Promise<void> {
  // Without “--local”, which would insist on hard links and fail when the data is on another disk.
  await git(project, 'clone', '--quiet', '--no-checkout', '--no-tags', project, target);
  await git(target, 'checkout', '--quiet', '--detach', commit);
}

/** For people: the short name of a commit and its day. */
export const describeCommit = (folder: string, commit: string): Promise<string> =>
  git(folder, 'show', '--no-patch', '--format=%h from %cs', commit);
