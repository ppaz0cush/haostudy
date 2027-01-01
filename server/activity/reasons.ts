import { contentFieldsOf, idsIn, isSame, textFieldsOf, type Id, type RecordRef } from '@/domain';
import { present, type Note, type Outline, type Remainder } from './outline';

/** A part of why something stays, and in which of the notes of other jobs the reason for it can be. */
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
  /** The last batch of it. */
  revision: number;
  before: string | null;
  after: string | null;
  /** Of a text, a drawing or something deleted: whether nobody has written or deleted it later. */
  isLatest: 0 | 1 | null;
}

const parse = (state: string) => JSON.parse(state) as Record<string, unknown>;

/** Whether all of the fields have now what another job has made of them later. */
export const hasSet =
  (fields: readonly string[], { now, since }: Pick<Present, 'now' | 'since'>) =>
  ({ revision, before, after }: OtherNote): boolean => {
    if (revision <= since || !before || !after || !now || fields.length === 0) return false;
    const [had, has] = [parse(before), parse(after)];
    const record = now as Record<string, unknown>;
    return fields.every((it) => isSame(has[it], record[it]) && !isSame(had[it], record[it]));
  };

/** Whether another job has made it refer to something. */
const hasLinked =
  (id: Id) =>
  ({ before, after }: OtherNote): boolean =>
    Boolean(after?.includes(`"${id}"`)) && !before?.includes(`"${id}"`);

/**
 * For a text or drawing that the job has `left` in this version. Only when another job is the only one that has written in it
 * since, everything that is different comes from that one. Who has written which block would take reading all versions.
 */
export const clueOfContent = (
  { table, id }: Pick<Note, 'table' | 'id'>,
  left: string | null,
  stay: Remainder,
): Clue => ({
  stay,
  table,
  id,
  isReason: ({ before, isLatest }) => isLatest === 1 && before === left,
});

interface Present {
  now: object | undefined;
  /** The batch with which the job began to change it. */
  since: number;
  /** With which version the job has begun a text or drawing; null: somebody else has. */
  leftText: (id: Id) => string | null;
}

/** For a record, as it is at present. When its text has stayed as well, that has to be from the same job. */
export function cluesOf(
  { collection, id }: RecordRef,
  stay: Remainder,
  { now, since, leftText }: Present,
): Clue[] {
  const { because, by, fields = [] } = stay;
  const clue = (isReason: Clue['isReason']): Clue => ({ stay, table: collection, id, isReason });
  if (by) return [{ stay, table: by.collection, id: by.id, isReason: hasLinked(id) }];
  if (because === 'deleted') return [clue((it) => it.after === null && it.isLatest === 1)];
  const written = contentFieldsOf(collection).filter((it) => fields.includes(it));
  const table = textFieldsOf(collection).length > 0 ? 'documents' : 'drawings';
  const texts = written.flatMap((it) => (now ? idsIn(now, it) : []));
  const others = fields.filter((it) => !(written as readonly string[]).includes(it));
  return [
    ...texts.map((text) => clueOfContent({ table, id: text }, leftText(text), stay)),
    ...(texts.length === 0 || others.length > 0 ? [clue(hasSet(others, { now, since }))] : []),
  ];
}

const IS_LATEST = `
  CASE WHEN n.after IS NULL THEN NOT EXISTS (SELECT 1 FROM changes c WHERE c.workspace_id = n.workspace_id
      AND c.table_name = n.table_name AND c.record_id = n.record_id AND c.revision > n.revision AND c.kind = 'delete')
    ELSE n.after = CAST(CASE n.table_name ${present(['documents', 'drawings'], () => 't.revision')} END AS TEXT) END`;

/**
 * Says for everything that stays because of another job which one that is, because the user can take that back first. It is
 * only named when that is certain and all of it is from there. What he has done himself is in no note.
 */
export async function nameOtherJobs(
  db: D1Database,
  { workspace, jobId }: Outline,
  clues: readonly Clue[],
): Promise<void> {
  if (clues.length === 0) return;
  const { results } = await db
    .prepare(
      `SELECT n.table_name AS "table", n.record_id AS id, n.job_id AS job, n.revision, n.before, n.after, ${IS_LATEST} AS isLatest
       FROM (SELECT DISTINCT value->>0 AS name, value->>1 AS id FROM json_each(?2)) r
       CROSS JOIN ai_changes n ON n.workspace_id = ?1 AND n.table_name = r.name AND n.record_id = r.id
       WHERE n.job_id <> ?3 AND n.job_id NOT LIKE '%/undo' AND n.undone <> 1 ORDER BY n.first_revision DESC`,
    )
    .bind(workspace.id, JSON.stringify(clues.map(({ table, id }) => [table, id])), jobId)
    .all<OtherNote>();
  for (const [stay, parts] of Map.groupBy(clues, (clue) => clue.stay)) {
    const [job, ...others] = new Set(
      parts.map(
        ({ table, id, isReason }) =>
          results.find((it) => it.table === table && it.id === id && isReason(it))?.job,
      ),
    );
    if (job && others.length === 0) stay.job = job;
  }
}
