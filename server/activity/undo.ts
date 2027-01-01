import { isContentTable, type RecordChange } from '@/contract';
import { nextPortion, type Id, type NumberedName } from '@/domain';
import { isUser } from '../auth/access';
import { ApiError } from '../http/errors';
import { requireValid } from '../records/validate';
import { untilSaved } from '../shared/edit';
import { saveChanges } from '../workspaces/save';
import { isRefusedByGuard, positionOf } from '../workspaces/workspaces';
import { findWorkedOn, takeBackContents } from './contents';
import { noteBatch } from './notes';
import {
  openNotes,
  readOutline,
  thingsToTakeBack,
  undoingOf,
  type Note,
  type Outline,
  type Remainder,
  type Thing,
} from './outline';
import { rememberProgress, type Marks } from './progress';
import { nameOtherJobs } from './reasons';
import { takeBackRecords } from './records';
import { takeBackSettings } from './settings';

/** How much one request takes back, roughly in characters, so that the computing time of the free plan is enough. */
const PORTION = 150_000;
/** Each one needs all of the computing time again. */
const ATTEMPTS = 4;

export interface Progress {
  /** How many of the things that the job has changed are still to come. */
  left: number;
  changed: number;
  stays: Map<Note, Remainder>;
  /** Concepts that came back with a number behind their names. */
  numbered: NumberedName[];
}

/**
 * Takes back what a job has done, or brings it back, and what others have done since stays. A large job needs several calls,
 * until nothing is left. Whatever happens in between, everything fits together after each of them.
 */
export const takeBack = (
  db: D1Database,
  jobId: Id,
  isBringingBack: boolean,
  actor: string,
  limit = PORTION,
): Promise<Progress> =>
  untilSaved(async () => {
    const outline = await readOutline(db, jobId, isBringingBack);
    if (!isUser(actor)) requireAllowed(outline);
    const { open, isRest } = openNotes(outline);
    const [settings, others] = [true, false].map((isSetting) =>
      open.filter(({ table }) => (table === 'settings') === isSetting),
    ) as [Note[], Note[]];
    const chosen =
      settings.length > 0
        ? await takeBackSettings(db, outline, settings, actor, others.length === 0)
        : { changed: 0, stays: new Map<Note, Remainder>() };
    if (others.length === 0) return { ...chosen, left: 0, numbered: [] };
    const { left, changed, stays, numbered } = await takeBackPortion(
      db,
      outline,
      others,
      isRest,
      actor,
      limit,
    );
    return {
      left,
      changed: chosen.changed + changed,
      stays: new Map([...chosen.stays, ...stays]),
      numbered,
    };
  }, ATTEMPTS);

/** What only the user can do, although every AI that may write can undo the jobs of all others. */
function requireAllowed({ isBringingBack, isUndoneByUser, notes }: Outline): void {
  const refuse = (reason: string) =>
    new ApiError('forbidden', `${reason} in the app, on the page /ai-activity`);
  if (isBringingBack) {
    if (isUndoneByUser)
      throw refuse('The user has undone this himself. Only he can bring it back:');
    return;
  }
  // Not one that the job has only deleted and restored, together with its concept.
  const hasPractice = notes.some(
    ({ table, wasThere, isThere }) => table === 'practiceResults' && isThere && !wasThere,
  );
  if (hasPractice) {
    throw refuse('This job has recorded practice, which only the user can take back:');
  }
}

async function takeBackPortion(
  db: D1Database,
  outline: Outline,
  open: readonly Note[],
  isRest: boolean,
  actor: string,
  limit: number,
): Promise<Progress> {
  const { portion, left } = nextPortion(thingsToTakeBack(outline, open), limit);
  const [texts, records] = [true, false].map((isContent) =>
    portion.filter(({ table }) => isContentTable(table) === isContent),
  ) as [Thing[], Thing[]];
  const workedOn = await findWorkedOn(db, outline, portion);
  const contents = await takeBackContents(db, outline.workspace.id, texts, workedOn.drawings);
  const others = await takeBackRecords(db, outline, {
    things: records,
    left,
    workedOn,
    texts: contents.changes,
  });
  const later = new Set([...left, ...others.unclear]);
  // Everything here waits for what comes later, so it has to be looked at together.
  if (portion.length > 0 && portion.every((it) => later.has(it))) {
    return takeBackPortion(db, outline, open, isRest, actor, limit * 2);
  }
  await nameOtherJobs(db, outline, [...contents.clues, ...others.clues]);

  const done = new Set(portion.flatMap((it) => (later.has(it) ? [] : it.notes)));
  const stays = new Map([...contents.stays, ...others.stays].filter(([note]) => done.has(note)));
  const changes = [...contents.changes, ...others.changes];
  const isLast = later.size === 0;
  const marks: Marks = new Map();
  if (isRest) for (const note of open) marks.set(note, 'later');
  for (const note of done) marks.set(note, stays.get(note) ?? null);
  const step = { marks, actor, hasChanged: changes.length > 0, isLast };
  await save(db, outline, changes, actor, rememberProgress(db, outline, step));
  return { left: later.size, changed: changes.length, stays, numbered: others.numbered };
}

/** As one change like any other, so open tabs get it and the history knows about it. */
async function save(
  db: D1Database,
  { workspace, jobId, isBringingBack }: Outline,
  changes: readonly RecordChange[],
  actor: string,
  progress: readonly D1PreparedStatement[],
): Promise<void> {
  const since = positionOf(workspace);
  if (changes.length > 0) {
    requireValid(changes, Number.POSITIVE_INFINITY);
    const batch = { workspaceId: workspace.id, revision: since.revision + 1 };
    const tables = new Set(changes.map(({ table }) => table));
    await saveChanges(
      db,
      workspace.id,
      { since, batch: crypto.randomUUID(), changes: [...changes], lost: [], late: false },
      actor,
      {
        alongside: [
          ...(isBringingBack ? [] : noteBatch(db, batch, undoingOf(jobId), tables)),
          ...progress,
        ],
      },
    );
    return;
  }
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE workspaces SET revision = iif(status = 'current' AND revision = ?2 AND head = ?3, revision, NULL)
           WHERE id = ?1`,
        )
        .bind(workspace.id, since.revision, since.head),
      ...progress,
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError('behind', 'Something else was saved in the meantime');
  }
}
