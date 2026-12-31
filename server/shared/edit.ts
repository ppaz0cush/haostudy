import { isContentTable, type TableName, type WireRecords } from '@/contract';
import type { Id } from '@/domain';
import type { Job } from '../activity/jobs';
import { noteChanges } from '../activity/notes';
import { ApiError } from '../http/errors';
import { requireValid } from '../records/validate';
import { saveChanges } from '../workspaces/save';
import { positionOf, type WorkspaceRow } from '../workspaces/workspaces';
import { requireRecord } from './references';
import { findAnswer, readAnswer, rememberAnswer, type Repeatable } from './remembered-answers';
import { parseRows, prepareSelection, withIds, type Selection } from './selection';
import { WorkingCopy } from './working-copy';

/** Who makes a change, and under which conditions. */
export interface Editor {
  db: D1Database;
  /** For the history. */
  actor: string;
  /** What it belongs to, so that it can be taken back together with the rest; null for the user himself. */
  job: Job | null;
  /** The versions that the caller has seen; null when any will do. */
  expected: readonly string[] | null;
  repeatable: Repeatable | null;
}

export interface Edit<T> {
  /** Everything that the change looks at. The copy knows nothing else. */
  load: readonly Selection[];
  /** Makes the change and says what to answer. It runs again when somebody else has saved in between. */
  change: (copy: WorkingCopy) => T;
  /** When it was found out what to load. If somebody has saved since, this has to be found out again. */
  since?: Pick<WorkspaceRow, 'id' | 'revision'> | undefined;
  /** The text or drawing that it replaces becomes a version, also when the same job has written it a moment ago. */
  keepsVersion?: boolean;
}

/** Agents like to send ten requests at once. Each time, at least one of them gets through. */
const ATTEMPTS = 12;
const LONGEST_WAIT = 100;

/**
 * The way in which programs change something: takes the records out of the database, applies operations of the
 * domain, and saves like the app does. So open tabs learn about it, and the history knows what was there before.
 * When only the database knows what to load, `task` is a function that finds it out. It should not fail when nothing is
 * left to do, but let `change` do so: then a request that is repeated still gets its answer.
 */
export const edit = <T extends object>(
  editor: Editor,
  task: Edit<T> | (() => Promise<Edit<T>>),
): Promise<T> =>
  untilSaved(async () => tryEdit(editor, typeof task === 'function' ? await task() : task));

/** Looks and saves again as long as somebody else has saved in between. */
export async function untilSaved<T>(save: () => Promise<T>, attempts = ATTEMPTS): Promise<T> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await save();
    } catch (error) {
      const wasOvertaken =
        error instanceof ApiError && ['behind', 'workspace_replaced'].includes(error.code);
      if (!wasOvertaken) throw error;
    }
    // Otherwise, requests that began together would get into each other's way again.
    await new Promise((resolve) => setTimeout(resolve, Math.random() * LONGEST_WAIT));
  }
  throw new ApiError(
    'unavailable',
    'Something else is being saved all the time. Nothing was changed; try again in a few seconds',
  );
}

async function tryEdit<T extends object>(
  { db, actor, job, repeatable }: Editor,
  { load, change, since: seen, keepsVersion = !job }: Edit<T>,
): Promise<T> {
  const [current, answered, ...found] = await db.batch([
    db.prepare("SELECT * FROM workspaces WHERE status = 'current'"),
    findAnswer(db, repeatable),
    ...load.map((selection) => prepareSelection(db, selection)),
  ]);
  const workspace = current?.results[0] as WorkspaceRow | undefined;
  if (!workspace) {
    throw new ApiError(
      'not_found',
      'There is no data yet. Somebody has to open the app in a browser first and choose how to start',
    );
  }
  const before = readAnswer(answered, repeatable);
  if (before) return before as T;
  if (seen && (seen.id !== workspace.id || seen.revision !== workspace.revision)) {
    throw new ApiError('behind', 'Something else was saved in the meantime');
  }

  const copy = new WorkingCopy(
    workspace,
    load.map(({ table }, index) => [table, parseRows(found[index])] as const),
  );
  const answer = change(copy);
  // What the user has seen last becomes a version, however short it was there. For a job, `keepVersions` knows what it needs.
  const changes = copy
    .changes()
    .map((it) => (isContentTable(it.table) ? { ...it, keepsVersion } : it));
  if (changes.length === 0) return answer;
  // A small request can make a large text even larger, so its own size says nothing.
  requireValid(changes, Number.POSITIVE_INFINITY);
  const since = positionOf(workspace);
  const batch = { workspaceId: workspace.id, revision: since.revision + 1, actor };
  // Only the picture of a drawing is ever removed here, and the app makes it again. So it is nothing that a job has deleted.
  const noted = changes.filter(({ table, value }) => value || table !== 'attachments');
  await saveChanges(
    db,
    workspace.id,
    { since, batch: crypto.randomUUID(), changes, lost: [], late: false },
    actor,
    {
      known: workspace,
      job: job?.id ?? null,
      alongside: [
        ...(job ? noteChanges(db, batch, job, new Set(noted.map(({ table }) => table))) : []),
        ...(repeatable ? rememberAnswer(db, repeatable, answer) : []),
      ],
    },
  );
  return answer;
}

/** Changes one record that has to exist, in the version that the caller has seen. */
export const editRecord = <K extends TableName, T extends object>(
  editor: Editor,
  {
    table,
    id,
    load = [],
    change,
    keepsVersion,
  }: {
    table: K;
    id: Id;
    load?: readonly Selection[];
    change: (copy: WorkingCopy, record: WireRecords[K]) => T;
    keepsVersion?: boolean;
  },
): Promise<T> =>
  edit(editor, {
    load: [withIds(table, [id]), ...load],
    change: (copy) => {
      const record = requireRecord(copy, table, id);
      requireExpected(editor, copy.found(table, id).version);
      return change(copy, record);
    },
    keepsVersion,
  });

export function requireExpected({ expected }: Editor, version: string): void {
  if (!expected || expected.includes(version)) return;
  throw new ApiError(
    'changed_meanwhile',
    `It was changed since you have read it, so nothing was done. Read it again, check whether your change still makes sense, and send the new version as If-Match: "${version}"`,
    { version },
  );
}
