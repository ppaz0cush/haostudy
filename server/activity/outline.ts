import { isContentTable, TABLE_NAMES, type TableName } from '@/contract';
import type { Id, NotedThing, RecordRef, Stay } from '@/domain';
import { TEXT_FIELDS } from '../history/deleted';
import { CONTENT_SIZE } from '../history/versions';
import { ApiError } from '../http/errors';
import { DEFINITIONS } from '../records/definitions';
import { CURRENT_WORKSPACE } from '../shared/selection';
import type { WorkspaceRow } from '../workspaces/workspaces';

/** What of a note was not taken back, and why. */
export interface Remainder {
  /** `missing`: an earlier version is not there any more. */
  because: Stay['because'] | 'missing';
  fields?: string[];
  /** Of a text: the blocks, and how the first of them begin. */
  blocks?: Id[];
  excerpts?: string[];
  /** What needs it. */
  by?: RecordRef;
  /** Another job that has done this. */
  job?: Id;
}

/** What a job has done to a record until somebody else has changed it, without the record itself. */
export interface Note {
  table: TableName | 'settings';
  id: Id;
  /** The first batch, and the last one. */
  first: number;
  revision: number;
  wasThere: 0 | 1;
  isThere: 0 | 1;
  /** Of a text or drawing the batch that wrote this version, and of a setting its value. */
  before: string | null;
  after: string | null;
  undone: 0 | 1 | 2;
  stayed: Remainder | null;
  /** The batch that wrote it as it is now, or the value of the setting; null when it does not exist. */
  now: number | string | null;
  size: number;
  /** Of practice, what was practiced: a question, or a concept in Tech. */
  questionId: Id | null;
  /** The text that belongs to it. */
  documentId: Id | null;
  /** Of a topic, what it had before and after. */
  fundamentals: readonly Id[] | null;
}
type Row = Omit<Note, 'stayed' | 'fundamentals'> & {
  stayed: string | null;
  fundamentals: string | null;
};
/** Nearly all are, and a large job has thousands that are read for each part of it. So they are not even copied. */
const isComplete = (row: Row | Note): row is Note => !row.stayed && !row.fundamentals;

export interface Outline {
  workspace: WorkspaceRow;
  jobId: Id;
  isUndoneByUser: boolean;
  /** Whether the notes are about what undoing the job has done. */
  isBringingBack: boolean;
  /** Latest first, without those about `ownTexts` that nobody has saved since. */
  notes: Note[];
  /** The texts that the job has begun in what it has created itself. They stay or go together with it. */
  ownTexts: ReadonlySet<Id>;
  /** Everything that is deleted by this is one entry of the trash, also when it takes several requests. */
  step: string;
}

/** What undoing a job has done itself belongs to this one, so that it can be taken back as well. */
export const undoingOf = (jobId: Id): Id => `${jobId}/undo`;

const CONTENT = TABLE_NAMES.filter(isContentTable);
/** Says something about the record of the note `n`, as it is now. */
export const present = <T extends TableName>(
  tables: readonly T[],
  expression: (table: T) => string,
) =>
  tables
    .map(
      (table) =>
        `WHEN '${table}' THEN (SELECT ${expression(table)} FROM ${DEFINITIONS[table].table} t
           WHERE t.workspace_id = n.workspace_id AND t.id = n.record_id)`,
    )
    .join(' ');

const TEXTS = [...new Set(TEXT_FIELDS.map(({ path }) => path))];
const oneOf = (paths: readonly string[]) =>
  `coalesce(${['after', 'before'].flatMap((state) => paths.map((path) => `n.${state}->>'${path}'`)).join(', ')})`;

/** A text that the job has begun and nobody has saved since. */
const isNewText = `(n.table_name = 'documents' AND n.before IS NULL AND n.stayed IS NULL AND n.after = (SELECT CAST(revision AS TEXT)
      FROM documents WHERE workspace_id = n.workspace_id AND id = n.record_id))`;

const OUTLINE = `
  SELECT n.table_name AS "table", n.record_id AS id, n.first_revision AS first, n.revision, n.undone, n.stayed,
    n.before IS NOT NULL AS wasThere, n.after IS NOT NULL AS isThere,
    iif(n.table_name IN ('documents', 'drawings', 'settings'), n.before, NULL) AS before,
    iif(n.table_name IN ('documents', 'drawings', 'settings'), n.after, NULL) AS after,
    iif(n.table_name = 'topics', (SELECT json_group_array(value) FROM (
      SELECT value FROM json_each(n.before, '$.fundamentalConceptIds')
      UNION ALL SELECT value FROM json_each(n.after, '$.fundamentalConceptIds'))), NULL) AS fundamentals,
    CASE n.table_name WHEN 'settings' THEN (SELECT value FROM settings WHERE name = n.record_id)
      ${present(TABLE_NAMES, () => 't.revision')} END AS now,
    CASE n.table_name ${present(CONTENT, (table) => CONTENT_SIZE[table])}
      ELSE coalesce(length(n.before), 0) + coalesce(length(n.after), 0) END AS size,
    iif(n.table_name = 'practiceResults', ${oneOf(['$.conceptId'])}, ${oneOf(['$.questionId'])}) AS questionId, ${oneOf(TEXTS)} AS documentId
  FROM ai_changes n INDEXED BY ai_changes_by_job
  WHERE n.workspace_id = ${CURRENT_WORKSPACE} AND n.job_id = ?1
    AND NOT ${isNewText} ORDER BY n.first_revision DESC`;

const NEW_TEXTS = `
  SELECT json_group_array(json_array(t.id, n.first_revision, t.revision, ${CONTENT_SIZE.documents}, n.undone)) AS texts
  FROM ai_changes n INDEXED BY ai_changes_by_job JOIN documents t ON t.workspace_id = n.workspace_id AND t.id = n.record_id
  WHERE n.workspace_id = ${CURRENT_WORKSPACE} AND n.job_id = ?1 AND ${isNewText}`;

/** All that is noted about a job, as far as it says what there is to do. The records themselves would be too much at once. */
export async function readOutline(
  db: D1Database,
  jobId: Id,
  isBringingBack: boolean,
): Promise<Outline> {
  const [current, jobs, noted, texts, steps] = (await db.batch([
    db.prepare("SELECT * FROM workspaces WHERE status = 'current'"),
    db
      .prepare(
        `SELECT undone_by_user FROM ai_jobs WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1`,
      )
      .bind(jobId),
    ...[OUTLINE, NEW_TEXTS].map((statement) =>
      db.prepare(statement).bind(isBringingBack ? undoingOf(jobId) : jobId),
    ),
    db
      .prepare(
        `SELECT min(first_revision) AS first FROM ai_changes
         WHERE workspace_id = ${CURRENT_WORKSPACE} AND job_id = ?1 AND table_name <> 'settings'`,
      )
      .bind(undoingOf(jobId)),
  ])) as unknown as [
    D1Result<WorkspaceRow>,
    D1Result<{ undone_by_user: 0 | 1 }>,
    D1Result<Row>,
    D1Result<{ texts: string }>,
    D1Result<{ first: number | null }>,
  ];
  const [workspace] = current.results;
  const [job] = jobs.results;
  if (!workspace || !job) throw noSuchJob(jobId);
  const notes = noted.results.map((row): Note => {
    if (isComplete(row)) return row;
    const [stayed, fundamentals] = [row.stayed, row.fundamentals].map((it) => it && JSON.parse(it));
    return { ...row, stayed, fundamentals };
  });
  const newTexts = (JSON.parse(texts.results[0]!.texts) as NewText[]).map(noteOf);
  const ownTexts = findOwnTexts([...notes, ...newTexts]);
  return {
    workspace,
    jobId,
    isUndoneByUser: job.undone_by_user === 1,
    isBringingBack,
    notes: [...notes, ...newTexts.filter(({ id }) => !ownTexts.has(id))],
    ownTexts,
    step: `${isBringingBack ? 'back' : 'undo'}_${jobId}_${steps.results[0]?.first ?? workspace.revision + 1}`,
  };
}

type NewText = [id: Id, first: number, revision: number, size: number, undone: Note['undone']];
const noteOf = ([id, first, revision, size, undone]: NewText): Note => ({
  table: 'documents',
  id,
  first,
  revision,
  wasThere: 0,
  isThere: 1,
  before: null,
  after: String(revision),
  undone,
  stayed: null,
  now: revision,
  size,
  questionId: null,
  documentId: null,
  fundamentals: null,
});

export const noSuchJob = (id: Id): ApiError =>
  new ApiError('not_found', `There is no job "${id}". GET /ai-activity lists all`);

/** Something that the job has changed, with the notes that are to be taken back now, latest first. */
export interface Thing extends NotedThing {
  table: TableName;
  notes: readonly Note[];
  /** The batch that wrote it as it is now; null when it does not exist. */
  now: number | null;
  documentId: Id | null;
}

/** The notes that nobody has tried to take back yet, or when there are none, those of which something has stayed. */
export function openNotes({ notes }: Outline): { open: Note[]; isRest: boolean } {
  const open = notes.filter(({ undone }) => undone === 0);
  if (open.length > 0) return { open, isRest: false };
  return { open: notes.filter(({ undone }) => undone === 2), isRest: true };
}

/** What there is to do, apart from settings. For everything else that was noted, nothing has to be done. */
export function thingsToTakeBack({ notes, ownTexts }: Outline, open: readonly Note[]): Thing[] {
  const isDone = ({ table, undone }: Note) => table === 'documents' && undone === 1;
  const done = Map.groupBy(notes.filter(isDone), ({ id }) => id);
  return groupNotes(open).flatMap((history): Thing[] => {
    const { table, id, now, isThere, questionId, documentId } = history[0]!;
    if (table === 'settings' || table === 'attachments') return [];
    const isGone = now === null;
    const thing = { table, id, questionId, documentId, now: now as number | null };
    if (isContentTable(table)) {
      // What was created is never deleted, and stays or goes together with what it belongs to.
      const changes = ownTexts.has(id)
        ? []
        : history.filter((it) => it.isThere && (it.wasThere || table === 'documents'));
      if (isGone || changes.length === 0) return [];
      // What is done is looked at once more: words that were there before the first change have to be there afterwards.
      const all = [...changes, ...(done.get(id) ?? [])].toSorted((a, b) => b.first - a.first);
      return [{ ...thing, notes: all, isCreated: false, isDeleted: false, cost: costOf(all) }];
    }
    const isCreated = !history.at(-1)!.wasThere;
    // Somebody has deleted it, unless the job has, after somebody had worked on it.
    if (isCreated && isGone && (isThere || history.length === 1)) return [];
    const cost = isCreated && isAsLeft(history) ? COST.untouched : costOf(history);
    const fundamentalConceptIds = history.flatMap(({ fundamentals }) => fundamentals ?? []);
    return [
      { ...thing, notes: history, isCreated, isDeleted: !isThere, cost, fundamentalConceptIds },
    ];
  });
}

/** Whether this was created and is still there, so that it may have to go. */
export const exists = ({ isCreated, now }: Thing): boolean => isCreated && now !== null;

/** Whether nobody else has saved it since the job did for the first time. */
export const isAsLeft = (history: readonly Note[]): boolean =>
  history.length === 1 && history[0]!.revision === history[0]!.now;

function findOwnTexts(notes: readonly Note[]): ReadonlySet<Id> {
  // The earliest note of something says whether the job has created it.
  const wasThere = new Map(notes.map((note) => [note.id, note.wasThere]));
  return new Set(
    notes.flatMap(({ id, documentId }) =>
      documentId && !wasThere.get(id) && wasThere.get(documentId) === 0 ? documentId : [],
    ),
  );
}

export const groupNotes = (notes: readonly Note[]): Note[][] => [
  ...Map.groupBy(notes, ({ table, id }) => `${table} ${id}`).values(),
];

/**
 * Roughly the characters that have to be looked at. A text is read three times, compared and written. Unpacking and keeping
 * versions of it takes as long for a short one.
 */
const COST = { untouched: 250, record: 1000, content: 25_000, text: 4 };
const costOf = (notes: readonly Note[]): number =>
  notes.reduce((sum, { table, size }) => {
    const each = isContentTable(table as TableName) ? COST.content : COST.record;
    return sum + each + size * (table === 'documents' ? COST.text : 1);
  }, 0);
