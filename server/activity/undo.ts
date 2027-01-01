import { isContentTable, type RecordChange } from '@/contract';
import { nextPortion, type Id, type NumberedName } from '@/domain';
import { ApiError } from '../http/errors';
import { requireValid } from '../records/validate';
import { untilSaved } from '../shared/edit';
import { saveChanges } from '../workspaces/save';
import { isRefusedByGuard, positionOf } from '../workspaces/workspaces';
import { findWorkedOn, takeBackContents } from './contents';
import { noteBatch } from './notes';
import {
  isOutside,
  openNotes,
  OUTSIDE,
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
import { takeBackPages } from './pages';
import { takeBackSettings } from './settings';

/** How much one request takes back, roughly in characters, so that the computing time of the free plan is enough. */
const PORTION = 150_000;
/** What belongs to no workspace comes first, each kind in a step of its own. */
const TAKE_BACK = { settings: takeBackSettings, renderPages: takeBackPages };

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
    const { open, isRest } = openNotes(outline);
    const others = open.filter(({ table }) => !isOutside(table));
    const outside = { changed: 0, stays: new Map<Note, Remainder>() };
    const tables = OUTSIDE.filter((name) => open.some(({ table }) => table === name));
    for (const name of tables) {
      const notes = open.filter(({ table }) => table === name);
      const isLast = others.length === 0 && name === tables.at(-1);
      const { changed, stays } = await TAKE_BACK[name](db, outline, notes, actor, isLast);
      outside.changed += changed;
      for (const [note, stay] of stays) outside.stays.set(note, stay);
    }
    if (others.length === 0) return { ...outside, left: 0, numbered: [] };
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
      changed: outside.changed + changed,
      stays: new Map([...outside.stays, ...stays]),
      numbered,
    };
  }, ATTEMPTS);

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
