import type { ComputerStatus } from '@/contract';
import { prepareVersion } from './prepare.ts';
import { readDate, readNewest, readNews, storeTheSame } from './project.ts';
import { readInUse, versionAt, writeInUse, type Failure, type InUse } from './store.ts';

type Status = NonNullable<ComputerStatus['version']>;
type Problem = Status['problem'];

export interface Updater {
  status: () => Promise<Status>;
  /** Goes on in the background, and says in `status` how it went. */
  update: () => Promise<void>;
  goBack: () => Promise<void>;
  /** When the app has to end, so that `tools/versions/start.ts` can start the version that is noted now. */
  isChanged: Promise<void>;
}

/**
 * Prepares other versions while this one is running. Null when nobody waits to start them, as with `--data`. The data and the
 * version in use are touched by nothing here, so whatever fails, the user goes on as before.
 */
export function createUpdater(home: string): Updater | null {
  const atStart = process.send ? readInUse(home) : null;
  if (!atStart) return null;
  const { current } = atStart;
  const { code } = versionAt(home, current);
  let isChanging = false;
  let failed: Failure | null = atStart.failed ?? null;
  const change = Promise.withResolvers<void>();

  const describeFailure = ({ reason }: Failure): Problem =>
    /ENOSPC|no space left|disk is full/i.test(reason)
      ? {
          title: 'No space for the new version',
          description:
            'The disk is full. You go on with the version that you had, and your notes are as they were. Delete something that you do not need, and try again.',
          reason,
        }
      : {
          title: 'Changing the version did not work',
          description:
            'You go on with the one that you had, and your notes are as they were. Give the reason to an agent, who can repair it.',
          reason,
        };

  const changeTo = async (commit: string, more: Partial<InUse>): Promise<void> => {
    if (isChanging) return;
    isChanging = true;
    failed = null;
    try {
      const inUse = readInUse(home) ?? atStart;
      const { project } = inUse;
      await prepareVersion(home, project, commit);
      writeInUse(home, { project, current: commit, before: current, previous: inUse, ...more });
      change.resolve();
    } catch (error) {
      failed = { commit, reason: (error as Error).message };
      isChanging = false;
    }
  };

  return {
    isChanged: change.promise,
    async update() {
      const newest = await readNewest((readInUse(home) ?? atStart).project);
      if (newest !== current) void changeTo(newest, {});
    },
    async goBack() {
      const before = readInUse(home)?.before;
      if (before && (await storeTheSame(code, before, current))) {
        void changeTo(before, { left: current });
      }
    },
    async status() {
      const { project, before, left } = readInUse(home) ?? atStart;
      // The folder of the project may have been moved, or be a repository that Git cannot read right now.
      let unreadable: Problem | null = null;
      const newest = await readNewest(project).catch((error: Error) => {
        unreadable = {
          title: 'Nobody can tell whether there is a new version',
          description: `HaoStudy cannot read its project in ${project}. Everything else works as before.`,
          reason: error.message,
        };
        return null;
      });
      const news =
        newest && newest !== current
          ? await readNews(project, current, newest).catch(() => [])
          : null;
      return {
        current,
        newest: newest && news ? { commit: newest, news, isDeclined: newest === left } : null,
        before:
          // Whoever has gone back from a version does not want to go back to it.
          before && before !== left
            ? {
                committedAt: await readDate(code, before),
                isCompatible: await storeTheSame(code, before, current),
              }
            : null,
        isChanging,
        problem:
          // About an older version, it would only confuse.
          failed && [newest, before].includes(failed.commit) ? describeFailure(failed) : unreadable,
      };
    },
  };
}
