import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';
import { isRefusedByGuard } from '../workspaces/workspaces';
import { noteValues } from './notes';
import { undoingOf, type Note, type Outline, type Remainder } from './outline';
import { rememberProgress } from './progress';
import { nameOtherJobs, type Clue } from './reasons';

/** What a setting is that nobody has chosen. If it was missing, a browser would send what it has shown so far. */
const NOT_CHOSEN = 'null';

/**
 * Takes back what the job has chosen, where nobody has chosen something else since. Settings belong to no workspace, so this
 * is a step of its own. Returns how many have changed, and what stays.
 */
export async function takeBackSettings(
  db: D1Database,
  outline: Outline,
  open: readonly Note[],
  actor: string,
  isLast: boolean,
): Promise<{ changed: number; stays: Map<Note, Remainder> }> {
  const values = new Map(open.map(({ id, now }) => [id, now as string | null]));
  const stays = new Map<Note, Remainder>();
  const clues: Clue[] = [];
  for (const note of open) {
    const value = values.get(note.id) ?? NOT_CHOSEN;
    const before = note.before ?? NOT_CHOSEN;
    if (value === note.after) values.set(note.id, before);
    else if (value !== before) {
      const stay: Remainder = { because: 'changed' };
      stays.set(note, stay);
      clues.push({
        stay,
        table: 'settings',
        id: note.id,
        isReason: ({ revision, after }) => after === value && revision > note.first,
      });
    }
  }
  await nameOtherJobs(db, outline, clues);

  const found = Object.fromEntries(open.map(({ id, now }) => [id, now]));
  const changes = [...values].flatMap(([id, value]) =>
    value === null || value === found[id] ? [] : [[id, value] as const],
  );
  const marks = new Map(open.map((note) => [note, stays.get(note) ?? null]));
  try {
    await db.batch([
      db
        .prepare(
          `UPDATE workspaces SET revision = iif(status = 'current' AND NOT EXISTS (SELECT 1 FROM json_each(?2) r
             LEFT JOIN settings s ON s.name = r.key WHERE s.value IS NOT r.value), revision, NULL) WHERE id = ?1`,
        )
        .bind(outline.workspace.id, JSON.stringify(found)),
      ...(outline.isBringingBack ? [] : [noteValues(db, undoingOf(outline.jobId), changes)]),
      db
        .prepare(
          `UPDATE settings SET value = r.value, updated_at = ?2 FROM json_each(?1) r WHERE name = r.key`,
        )
        .bind(JSON.stringify(Object.fromEntries(changes)), nowIso()),
      ...rememberProgress(db, outline, { marks, actor, hasChanged: changes.length > 0, isLast }),
    ]);
  } catch (error) {
    if (!isRefusedByGuard(error)) throw error;
    throw new ApiError('behind', 'A setting was changed in the meantime');
  }
  return { changed: changes.length, stays };
}
