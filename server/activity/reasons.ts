import { isSame, type Id, type RecordRef } from '@/domain';
import type { Note, Outline, Remainder } from './outline';

/** Something that stays, and in which of the notes of other jobs the reason for that can be. */
export interface Clue {
  stay: Remainder;
  table: Note['table'];
  id: Id;
  isReason: (note: OtherNote) => boolean;
}

interface OtherNote {
  table: Note['table'];
  id: Id;
  job: Id;
  before: string | null;
  after: string | null;
}

/** Whether one of the fields has now what another job has made of it. */
const hasSet =
  (fields: readonly string[], record: object | undefined) =>
  ({ before, after }: OtherNote): boolean => {
    const [had, has, now] = [before && JSON.parse(before), after && JSON.parse(after), record].map(
      (it) => (it ?? {}) as Record<string, unknown>,
    );
    return fields.some((it) => isSame(has![it], now![it]) && !isSame(had![it], now![it]));
  };

/** Whether another job has made it refer to something. */
const hasLinked =
  (id: Id) =>
  ({ before, after }: OtherNote): boolean =>
    Boolean(after?.includes(id)) && !before?.includes(id);

/** Where to look for a reason why something stays that is `now` like this. */
export function clueOf(
  { collection, id }: RecordRef,
  stay: Remainder,
  now: object | undefined,
): Clue {
  const { because, by, fields = [] } = stay;
  if (by) return { stay, table: by.collection, id: by.id, isReason: hasLinked(id) };
  const isReason =
    because === 'deleted' ? ({ after }: OtherNote) => after === null : hasSet(fields, now);
  return { stay, table: collection, id, isReason };
}

/** The same for a text or drawing: who has written it as it is now. */
export const clueOfText = ({ table, id, now }: Note, stay: Remainder): Clue => ({
  stay,
  table,
  id,
  isReason: ({ after }) => after === String(now),
});

/**
 * Says for everything that stays because of another job which one that is, because the user can take that back first. What he
 * has done himself is in no note.
 */
export async function nameOtherJobs(
  db: D1Database,
  { workspace, jobId }: Outline,
  clues: readonly Clue[],
): Promise<void> {
  if (clues.length === 0) return;
  const { results } = await db
    .prepare(
      `SELECT n.table_name AS "table", n.record_id AS id, n.job_id AS job, n.before, n.after
       FROM (SELECT DISTINCT value->>0 AS name, value->>1 AS id FROM json_each(?2)) r
       CROSS JOIN ai_changes n ON n.workspace_id = ?1 AND n.table_name = r.name AND n.record_id = r.id
       WHERE n.job_id <> ?3 AND n.job_id NOT LIKE '%/undo' AND n.undone <> 1 ORDER BY n.first_revision DESC`,
    )
    .bind(workspace.id, JSON.stringify(clues.map(({ table, id }) => [table, id])), jobId)
    .all<OtherNote>();
  for (const { stay, table, id, isReason } of clues) {
    const reason = results.find((it) => it.table === table && it.id === id && isReason(it));
    if (reason) stay.job ??= reason.job;
  }
}
