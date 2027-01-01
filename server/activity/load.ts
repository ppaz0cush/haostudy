import { isContentTable, migrateRecord, TABLE_NAMES, type TableName } from '@/contract';
import type { CollectionName, Id, JobNote } from '@/domain';
import { selectAll, selectNeighbours, selectTrees, type State } from '../shared/neighbours';
import {
  all,
  belongsTo,
  parseRows,
  prepareSelection,
  refersTo,
  select,
  withIds,
  type Found,
  type Selection,
} from '../shared/selection';
import { isAsLeft, type Note, type Outline, type Thing } from './outline';

export interface Loaded {
  /** For `WorkingCopy`. */
  found: [table: TableName, records: Found[]][];
  /** What the rules take back, latest first, and where it is from. */
  notes: Map<JobNote, Note>;
  /** What it has done to things whose turn is not now, but that are there again. */
  incomplete: JobNote[];
  /** They cannot return, because their text was deleted for good. */
  withoutText: Note[];
  /** What topics were in that are deleted. */
  parentOf: (topicId: Id) => Id | null | undefined;
}

/**
 * Loads everything that the rules look at to take back a part of a job, and nothing else. What was created and nobody has
 * touched since is not even read.
 */
export async function loadRecords(
  db: D1Database,
  { workspace, notes }: Outline,
  portion: readonly Thing[],
): Promise<Loaded> {
  const found: Loaded['found'] = TABLE_NAMES.map((table) => [table, []]);
  const load = async <Row>(
    statement: string,
    ids: readonly unknown[],
    selections: readonly Selection[],
  ): Promise<Row[]> => {
    const [rows, ...records] = await db.batch([
      db.prepare(statement).bind(workspace.id, JSON.stringify(ids)),
      ...selections.map((selection) => prepareSelection(db, selection)),
    ]);
    selections.forEach(({ table }, index) => found.push([table, parseRows(records[index])]));
    return rows!.results as Row[];
  };

  const touched = portion.filter((it) => !it.isCreated || !isAsLeft(it.notes));
  // A review that goes leaves its question as if it had never been made, so it has to be known.
  const practice = portion.filter(({ questionId }) => questionId);
  const incomplete = findIncomplete(notes, portion);
  const wanted = [...touched.flatMap((it) => it.notes), ...incomplete];
  const states = await load<StateRow>(
    STATES,
    wanted.map(keyOf),
    selectAll([...wanted, ...practice]),
  );
  const read = readStates(wanted, states);

  const returning = wanted.filter((it) => it.wasThere && !it.isThere && it.now === null);
  const texts = await load<{ id: Id }>(
    'SELECT t.id FROM json_each(?2) r CROSS JOIN documents t ON t.workspace_id = ?1 AND t.id = r.value',
    returning.flatMap(({ documentId }) => documentId ?? []),
    selectOthers([...read.keys()], found, portion),
  );
  const existing = new Set(texts.map(({ id }) => id));
  const withoutText = returning.filter(({ documentId: id }) => id && !existing.has(id));
  const lost = new Set(withoutText.map(({ id }) => id));
  const later = new Set(incomplete.map(({ id }) => id));
  return {
    found,
    notes: new Map([...read].filter(([{ id }]) => !lost.has(id) && !later.has(id))),
    incomplete: [...read.keys()].filter(({ id }) => later.has(id)),
    withoutText,
    parentOf: await readParentsOfDeleted(db, workspace.id),
  };
}

/** Few topics are ever deleted, so asking which of them matter would take longer. */
async function readParentsOfDeleted(db: D1Database, workspaceId: Id): Promise<Loaded['parentOf']> {
  const { results } = await db
    .prepare(
      `SELECT c.record_id AS id, c.before->>'$.parentId' AS parentId FROM changes c INDEXED BY changes_deletions
       WHERE c.workspace_id = ?1 AND c.table_name = 'topics' AND c.kind = 'delete' AND c.before IS NOT NULL
       ORDER BY c.revision`,
    )
    .bind(workspaceId)
    .all<{ id: Id; parentId: Id | null }>();
  const parents = new Map(results.map(({ id, parentId }) => [id, parentId]));
  return (topicId) => parents.get(topicId);
}

/**
 * What is back already gets what belonged to it back when that returns, although nothing else is to do with it now: topics,
 * which return before their fundamental concepts, and what somebody has restored.
 */
function findIncomplete(notes: readonly Note[], portion: readonly Thing[]): Note[] {
  const ids = new Set(portion.map(({ id }) => id));
  const isIncomplete = (it: Note) =>
    it.wasThere &&
    !it.isThere &&
    typeof it.now === 'number' &&
    (it.table === 'topics' || it.undone !== 1) &&
    !isContentTable(it.table as TableName) &&
    !ids.has(it.id);
  const incomplete = new Set(notes.filter(isIncomplete).map(({ id }) => id));
  return notes.filter(({ id }) => incomplete.has(id));
}

const keyOf = ({ table, id, first }: Note) => [table, id, first] as const;

interface StateRow {
  table: CollectionName;
  id: Id;
  first: number;
  version: number;
  before: string | null;
  after: string | null;
}

const STATES = `
  SELECT n.table_name AS "table", n.record_id AS id, n.first_revision AS first, n.data_version AS version, n.before, n.after
  FROM json_each(?2) r CROSS JOIN ai_changes n ON n.workspace_id = ?1
  AND n.table_name = r.value->>0 AND n.record_id = r.value->>1 AND n.first_revision = r.value->>2`;

function readStates(wanted: readonly Note[], rows: readonly StateRow[]): Map<JobNote, Note> {
  const byKey = new Map(rows.map((row) => [[row.table, row.id, row.first].join(' '), row]));
  return new Map(
    wanted
      .toSorted((a, b) => b.first - a.first)
      .flatMap((note) => {
        const row = byKey.get(keyOf(note).join(' '));
        if (!row) return [];
        const [before, after] = [row.before, row.after].map(
          (state) => state && migrateRecord(row.table, JSON.parse(state) as object, row.version),
        );
        const only = note.stayed?.fields;
        const change = { collection: row.table, id: row.id, before, after, ...(only && { only }) };
        return [[change as JobNote, note] as const];
      }),
  );
}

/** What the records referred to, or do now, and everything that could be in the way of their return. */
function selectOthers(
  notes: readonly JobNote[],
  found: Loaded['found'],
  portion: readonly Thing[],
): Selection[] {
  const states = [
    ...notes.flatMap(({ collection, before, after }) =>
      [before, after].flatMap((it) => (it ? [[collection, it] as State] : [])),
    ),
    ...found.flatMap(([table, records]) =>
      isContentTable(table) || table === 'attachments'
        ? []
        : records.map(({ value }) => [table, value] as State),
    ),
  ];
  const connections = portion.flatMap((it) =>
    it.table === 'relationships' && it.isCreated ? it.id : [],
  );
  const questions = [
    ...portion.flatMap(({ questionId }) => questionId ?? []),
    ...notes.flatMap(({ collection, id, before, after }) =>
      collection === 'questions' &&
      before &&
      after &&
      before.lastReviewedAt !== after.lastReviewedAt
        ? id
        : [],
    ),
  ];
  const returning = notes.flatMap(({ collection, id, before, after }) =>
    collection === 'concepts' && before && !after ? id : [],
  );
  return [
    ...selectNeighbours(states),
    select(
      'practiceResults',
      belongsTo([...questions, ...returning], 'practice_results_by_concept'),
    ),
    // Whether a value is a list depends on its field.
    ...(states.some(([collection]) => collection === 'concepts') ? [all('fields')] : []),
    select('boards', refersTo('boards', 'hiddenRelationshipIds', connections)),
    withIds('questions', questions),
    withIds('concepts', questions),
    select('questionReviews', belongsTo(questions, 'question_reviews_by_question')),
    select('attempts', belongsTo(questions, 'attempts_by_question')),
    ...selectTrees(portion.map(({ table }) => table)),
  ];
}
