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
  wasThere: boolean;
  isThere: boolean;
  /** Of a text or drawing the batch that wrote this version, and of a setting its value. */
  before: string | null;
  after: string | null;
  undone: 0 | 1 | 2;
  stayed: Remainder | null;
  /** The batch that wrote it as it is now, or the value of the setting; null when it does not exist. */
  now: number | string | null;
  size: number;
  /** Of practice, what was practiced. */
  questionId: Id | null;
  /** The text that belongs to it. */
  documentId: Id | null;
}

export interface Outline {
  workspace: WorkspaceRow;
  jobId: Id;
  /** Whether the notes are about what undoing the job has done. */
  isBringingBack: boolean;
  /** Latest first. */
  notes: Note[];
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

const OUTLINE = `
  SELECT n.table_name AS "table", n.record_id AS id, n.first_revision AS first, n.revision, n.undone, n.stayed,
    n.before IS NOT NULL AS wasThere, n.after IS NOT NULL AS isThere,
    iif(n.table_name IN ('documents', 'drawings', 'settings'), json_array(n.before, n.after), '[]') AS states,
    CASE n.table_name WHEN 'settings' THEN (SELECT value FROM settings WHERE name = n.record_id)
      ${present(TABLE_NAMES, () => 't.revision')} END AS now,
    CASE n.table_name ${present(CONTENT, (table) => CONTENT_SIZE[table])}
      ELSE coalesce(length(n.before), 0) + coalesce(length(n.after), 0) END AS size,
    ${oneOf(['$.questionId'])} AS questionId, ${oneOf(TEXTS)} AS documentId
  FROM ai_changes n INDEXED BY ai_changes_by_job
  WHERE n.workspace_id = ${CURRENT_WORKSPACE} AND n.job_id = ?1 ORDER BY n.first_revision DESC`;

type Row = Omit<Note, 'wasThere' | 'isThere' | 'before' | 'after' | 'stayed'> & {
  wasThere: number;
  isThere: number;
  states: string;
  stayed: string | null;
};

/** All that is noted about a job, as far as it says what there is to do. The records themselves would be too much at once. */
export async function readOutline(
  db: D1Database,
  jobId: Id,
  isBringingBack: boolean,
): Promise<Outline> {
  const [current, jobs, notes, steps] = (await db.batch([
    db.prepare("SELECT * FROM workspaces WHERE status = 'current'"),
    db
      .prepare(`SELECT id FROM ai_jobs WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1`)
      .bind(jobId),
    db.prepare(OUTLINE).bind(isBringingBack ? undoingOf(jobId) : jobId),
    db
      .prepare(
        `SELECT min(first_revision) AS first FROM ai_changes
         WHERE workspace_id = ${CURRENT_WORKSPACE} AND job_id = ?1 AND table_name <> 'settings'`,
      )
      .bind(undoingOf(jobId)),
  ])) as unknown as [
    D1Result<WorkspaceRow>,
    D1Result<{ id: Id }>,
    D1Result<Row>,
    D1Result<{ first: number | null }>,
  ];
  const [workspace] = current.results;
  if (!workspace || jobs.results.length === 0) throw noSuchJob(jobId);
  return {
    workspace,
    jobId,
    isBringingBack,
    notes: notes.results.map(({ wasThere, isThere, states, stayed, ...row }) => {
      const [before = null, after = null] = JSON.parse(states) as (string | null)[];
      return {
        ...row,
        wasThere: wasThere === 1,
        isThere: isThere === 1,
        before,
        after,
        stayed: stayed ? (JSON.parse(stayed) as Remainder) : null,
      };
    }),
    step: `${isBringingBack ? 'back' : 'undo'}_${jobId}_${steps.results[0]?.first ?? workspace.revision + 1}`,
  };
}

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
export function thingsToTakeBack({ notes }: Outline, open: readonly Note[]): Thing[] {
  const texts = createdTexts(notes);
  const isDone = ({ table, undone }: Note) => table === 'documents' && undone === 1;
  const done = Map.groupBy(notes.filter(isDone), ({ id }) => id);
  return groupNotes(open).flatMap((history): Thing[] => {
    const { table, id, now, isThere, questionId, documentId } = history[0]!;
    if (table === 'settings' || table === 'attachments') return [];
    const isGone = now === null;
    const thing = { table, id, questionId, documentId, now: now as number | null };
    if (isContentTable(table)) {
      // What was created is never deleted, and stays or goes together with what it belongs to.
      const changes = texts.has(id)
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
    return [{ ...thing, notes: history, isCreated, isDeleted: !isThere, cost }];
  });
}

/** Whether this was created and is still there, so that it may have to go. */
export const exists = ({ isCreated, now }: Thing): boolean => isCreated && now !== null;

/** Whether nobody else has saved it since the job did for the first time. */
export const isAsLeft = (history: readonly Note[]): boolean =>
  history.length === 1 && history[0]!.revision === history[0]!.now;

/** The texts that the job has begun in what it has created itself. */
function createdTexts(notes: readonly Note[]): ReadonlySet<Id> {
  const created = groupNotes(notes).filter((history) => !history.at(-1)!.wasThere);
  const begun = new Set(created.map(([latest]) => latest!.id));
  return new Set(
    created.flatMap(([latest]) => {
      const text = latest!.documentId;
      return text && begun.has(text) ? text : [];
    }),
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
