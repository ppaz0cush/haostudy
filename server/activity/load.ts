import { isContentTable, migrateRecord, TABLE_NAMES, type TableName } from '@/contract';
import {
  COLLECTION_NAMES,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  idsIn,
  linkFieldsOf,
  type CollectionName,
  type Collections,
  type Id,
  type JobNote,
} from '@/domain';
import {
  all,
  allOf,
  belongsTo,
  isOneOf,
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
  /** They cannot return, because their text was deleted for good. */
  withoutText: Note[];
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
  const wanted = [...touched.flatMap((it) => it.notes), ...findIncomplete(notes, portion)];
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
    selectNeighbours([...read.keys()], found, portion),
  );
  const existing = new Set(texts.map(({ id }) => id));
  const withoutText = returning.filter(({ documentId: id }) => id && !existing.has(id));
  const lost = new Set(withoutText.map(({ id }) => id));
  return {
    found,
    notes: new Map([...read].filter(([{ id }]) => !lost.has(id))),
    withoutText,
  };
}

/**
 * What is back already gets what belonged to it back when that returns, although nothing else is to do with it now: topics,
 * which return before their fundamental concepts, and what somebody has restored.
 */
const findIncomplete = (notes: readonly Note[], portion: readonly Thing[]): Note[] => {
  const ids = new Set(portion.map(({ id }) => id));
  return notes.filter(
    (it) =>
      it.wasThere &&
      !it.isThere &&
      typeof it.now === 'number' &&
      (it.table === 'topics' || it.undone !== 1) &&
      !isContentTable(it.table as TableName) &&
      !ids.has(it.id),
  );
};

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

const selectAll = (records: readonly { table: string; id: Id }[]): Selection[] =>
  [...Map.groupBy(records, ({ table }) => table as TableName)].map(([table, some]) =>
    withIds(table, [...new Set(some.map(({ id }) => id))]),
  );

/** What the records referred to, or do now, and everything that could be in the way of their return. */
function selectNeighbours(
  notes: readonly JobNote[],
  found: Loaded['found'],
  portion: readonly Thing[],
): Selection[] {
  const states = <K extends CollectionName>(collection: K) =>
    [
      ...notes.flatMap((it) => (it.collection === collection ? [it.before, it.after] : [])),
      ...found.flatMap(([table, records]) =>
        table === collection ? records.map(({ value }) => value) : [],
      ),
    ].filter((it) => it !== null) as Collections[K][];
  const idsOf = (table: TableName) =>
    portion.flatMap((it) => (it.table === table && it.isCreated ? it.id : []));

  const linked = COLLECTION_NAMES.flatMap((collection) =>
    linkFieldsOf(collection).flatMap(([field, table]) =>
      states(collection).flatMap((record) => idsIn(record, field).map((id) => ({ table, id }))),
    ),
  );
  const ends = states('relationships').flatMap((it) => [it.sourceId, it.targetId]);
  const nodes = states('boardNodes');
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
  return [
    ...selectAll([...linked, { table: 'relationshipTypes', id: FALLBACK_RELATIONSHIP_TYPE_ID }]),
    select(
      'relationships',
      allOf([belongsTo(ends, 'relationships_by_source'), isOneOf('t.target_id', ends)]),
    ),
    select(
      'boardNodes',
      allOf([
        belongsTo(
          nodes.map(({ boardId }) => boardId),
          'board_nodes_once_per_board',
        ),
        isOneOf(
          't.concept_id',
          nodes.map(({ conceptId }) => conceptId),
        ),
      ]),
    ),
    select('boards', refersTo('boards', 'hiddenRelationshipIds', idsOf('relationships'))),
    withIds('questions', questions),
    select('questionReviews', belongsTo(questions, 'question_reviews_by_question')),
    select('attempts', belongsTo(questions, 'attempts_by_question')),
    ...(portion.some(({ table }) => table === 'subpages') ? [all('subpages')] : []),
  ];
}
