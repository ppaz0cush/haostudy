import { env } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';
import type { RecordChange, TableName, WireRecord } from '@/contract';
import { changeBoard, getBoard } from '../boards/boards';
import { addConcept, changeConcept, getConcept } from '../concepts/concepts';
import { addText } from '../documents/documents';
import { getGraph } from '../graph/graph';
import { readHistory } from '../history/records';
import { tidyUp } from '../history/retention';
import { readEntry, readTrash } from '../history/trash';
import { prepareLeading } from '../mentions/leading';
import { findMentions } from '../mentions/mentions';
import { getOverview } from '../overview/overview';
import { getQuestion, removeQuestion } from '../questions/questions';
import { addReview } from '../questions/reviews';
import { findRecords } from '../records/read';
import type { SearchRequest } from '../search/schema';
import { search } from '../search/search';
import { prepareTexts } from '../search/texts';
import { startProgram } from '../testing/program';
import { prepareAllTexts } from '../testing/search';
import { saveChanges } from '../workspaces/save';
import { describeCurrentWorkspace } from '../workspaces/workspaces';
import type { Editor } from './edit';

/**
 * D1 is paid by the rows that it reads, and it reads all records of a kind unless a query names its index. So there
 * are many records here that none of the requests needs.
 */
const MANY = 400;
const dates = { createdAt: '2026-01-02T03:04:05.678Z', updatedAt: '2026-01-02T03:04:05.678Z' };

const TOPICS = 4;
const DRAWINGS = 40;
/** What has happened to the questions, one after the other, for two hundred days. Half of it is older than what the log keeps. */
const LOG = 10 * MANY;
/** What was deleted long ago: a connection, and then both of its concepts. */
const DELETED = 20;

const each = (
  table: TableName,
  make: (index: number) => WireRecord,
  length = MANY,
): RecordChange[] =>
  Array.from({ length }, (_, index) => {
    const value = make(index);
    return { table, id: value.id, value };
  });

beforeAll(async () => {
  const program = await startProgram();
  await program.store([
    ...each(
      'topics',
      (index) => ({
        id: `top_${index}`,
        name: `Topic ${index}`,
        description: '',
        color: 'gray',
        parentId: null,
        fundamentalConceptIds: [],
        order: index,
        ...dates,
      }),
      TOPICS,
    ),
    ...each(
      'drawings',
      (index) => ({
        id: `drw_${index}`,
        content: '{}',
        preview: null,
        conflicts: '[]',
        plainText: `Drawing ${index}`,
        ...dates,
      }),
      DRAWINGS,
    ),
    ...each('documents', (index) => ({
      id: `doc_${index}`,
      format: 'blocks',
      formatVersion: 1,
      blocks: JSON.stringify(
        index < DRAWINGS
          ? [{ id: 'b', type: 'drawing', props: { drawingId: `drw_${index}` }, children: [] }]
          : [],
      ),
      plainText: `Answer ${index}`,
      ...dates,
    })),
    ...each('concepts', (index) => ({
      id: `cpt_${index}`,
      title: `Concept ${index}`,
      description: '',
      topicIds: [`top_${index % TOPICS}`],
      subpageIds: [],
      status: 'new',
      priority: 'medium',
      documentId: null,
      archivedAt: null,
      typeId: null,
      missed: '',
      lastResult: null,
      practicedAt: null,
      practiceCount: 0,
      values: {},
      datesSetAt: null,
      ...dates,
    })),
    ...each('relationships', (index) => ({
      id: `rel_${index}`,
      sourceId: `cpt_${index}`,
      targetId: `cpt_${(index + 1) % MANY}`,
      typeId: 'rlt_related',
      directed: false,
      label: '',
      note: '',
      ...dates,
    })),
    ...each('questions', (index) => ({
      id: `qst_${index}`,
      title: `Question ${index}`,
      note: '',
      subpageIds: [],
      topicIds: [`top_${index % TOPICS}`],
      conceptIds: [`cpt_${index}`],
      status: 'new',
      priority: 'medium',
      answerDocumentId: `doc_${index}`,
      difficulty: 'medium',
      confidence: 3,
      reviewCount: 1,
      lastReviewedAt: dates.createdAt,
      archivedAt: null,
      typeId: null,
      missed: '',
      lastResult: null,
      practicedAt: null,
      practiceCount: 0,
      values: {},
      datesSetAt: null,
      ...dates,
    })),
    ...each('questionReviews', (index) => ({
      id: `rev_${index}`,
      questionId: `qst_${index}`,
      reviewedAt: dates.createdAt,
      confidence: 3,
      previousConfidence: null,
    })),
    ...each('boards', (index) => ({
      id: `brd_${index}`,
      name: `Board ${index}`,
      description: '',
      subpageIds: [],
      topicIds: [],
      priority: 'low',
      hiddenRelationshipIds: [],
      drawingIds: [],
      isMindmap: false,
      datesSetAt: null,
      ...dates,
    })),
    ...each('boardNodes', (index) => ({
      frameId: null,
      id: `nod_${index}`,
      boardId: `brd_${index}`,
      conceptId: `cpt_${index}`,
      x: 0,
      y: 0,
      width: 160,
      height: 42,
      shape: 'rounded',
      color: null,
      ...dates,
    })),
  ]);
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO changes (workspace_id, revision, table_name, record_id, kind, batch_id, step_id, at, actor, data_version, before)
       WITH RECURSIVE one (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM one WHERE i < ?1 - 1)
       SELECT ?2, 100 + i, 'questions', 'qst_' || (i % CAST(?3 AS INTEGER)), 'update', 'b' || i, NULL,
         strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || (200 - 200.0 * i / ?1) || ' days'), 'browser', 1, '{"title":"Before"}'
       FROM one`,
    ).bind(LOG, program.workspaceId, MANY),
    env.DB.prepare(
      `INSERT INTO changes (workspace_id, revision, table_name, record_id, kind, batch_id, step_id, at, actor, data_version, before)
       WITH RECURSIVE one (i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM one WHERE i < ?1 - 1)
       SELECT ?2, 100 + i, r.value->>0, r.value->>1 || '_' || i, 'delete', 'b' || i, r.value->>2 || '_' || i, ?3, 'browser', 1,
         iif(r.value->>1 = 'gone', json_object('sourceId', 'first_' || i, 'targetId', 'second_' || i), '{"title":"Gone"}')
       FROM one CROSS JOIN json_each('[["relationships","gone","cut"],["concepts","first","step"],["concepts","second","step"]]') r`,
    ).bind(DELETED, program.workspaceId, dates.createdAt),
    env.DB.prepare('UPDATE workspaces SET revision = ?1, head = ?2 WHERE id = ?3').bind(
      100 + LOG - 1,
      `b${LOG - 1}`,
      program.workspaceId,
    ),
  ]);
});

/** The database, and how many rows it has read and written. */
function counted() {
  let read = 0;
  let written = 0;
  const db: Pick<D1Database, 'prepare' | 'batch'> = {
    // Whatever is asked for alone counts as well.
    prepare: (sql) => {
      const statement = env.DB.prepare(sql);
      const bind = statement.bind.bind(statement);
      return Object.assign(statement, {
        bind: (...values: unknown[]) => countAlone(bind(...values)),
      });
    },
    batch: async <T>(statements: D1PreparedStatement[]) => {
      const results = await env.DB.batch<T>(statements);
      for (const { meta } of results) {
        read += meta.rows_read;
        written += meta.rows_written;
      }
      return results;
    },
  };
  const countAlone = (statement: D1PreparedStatement) => {
    const all = statement.all.bind(statement);
    return Object.assign(statement, {
      all: async <T>() => {
        const result = await all<T>();
        read += result.meta.rows_read;
        return result;
      },
    });
  };
  return { db: db as D1Database, rowsRead: () => read, rowsWritten: () => written };
}

const current = async () => (await describeCurrentWorkspace(env.DB))!;

const editor = (db: D1Database): Editor => ({
  db,
  actor: 'key: Test',
  job: null,
  expected: null,
  repeatable: null,
});

async function deleteInApp(db: D1Database, ...records: [TableName, string][]): Promise<void> {
  const { id: workspaceId, revision, head } = (await describeCurrentWorkspace(env.DB))!;
  const changes = records.map(([table, id]): RecordChange => ({ table, id, value: null }));
  const batch = crypto.randomUUID();
  const request = { since: { revision, head }, batch, changes, lost: [], late: false };
  await saveChanges(db, workspaceId, request, 'Edge on Windows');
}

/** What the search looks through: the texts that belong to concepts and questions, and what is in their drawings. */
const SEARCHED = 3 * MANY + TOPICS + MANY + DRAWINGS;

const searchFor = (db: D1Database, query: string, filter: Partial<SearchRequest> = {}) =>
  search(db, { query, archived: 'any', titles: 'yes', limit: 20, offset: 0, ...filter });

// Every search reads everything. A program that searches all day would use up what may be read in a day otherwise.
it.each([
  ['nothing', 'nowhere', 0],
  ['a few records', 'drawing 1', 13],
  ['many records', 'question', MANY],
])('to find %s, each text is read once', async (_, query, hits) => {
  await prepareAllTexts();
  const { db, rowsRead } = counted();
  const { total } = await searchFor(db, query);
  expect(total).toBe(hits);
  expect(rowsRead()).toBeGreaterThan(SEARCHED);
  expect(rowsRead()).toBeLessThan(SEARCHED + 4 * hits + MANY / 2);
});

it.each<[string, Partial<SearchRequest>, number, number]>([
  ['a topic', { topicIds: ['top_1'] }, 93, SEARCHED + MANY / 2],
  ['a board', { boardIds: ['brd_1', 'brd_2'] }, 2, MANY / 2],
  ['a page', { subpageIds: ['spg_1'] }, 0, MANY / 2],
  [
    'a type and more',
    { types: ['concept'], topicIds: ['top_1'], boardIds: ['brd_1'] },
    1,
    2 * MANY,
  ],
])('to search with a filter for %s, not much is read besides', async (_, filter, hits, most) => {
  const { db, rowsRead } = counted();
  expect(await searchFor(db, '1', filter)).toMatchObject({ total: hits });
  expect(rowsRead()).toBeLessThan(most);
});

it('to find what mentions a concept, each text and its owner are read once, and the drawings', async () => {
  const { db, rowsRead } = counted();
  const { total } = await findMentions(db, { of: 'cpt_7', limit: 50, offset: 0 });
  expect(total).toBe(0);
  expect(rowsRead()).toBeLessThan(3 * MANY + 2 * DRAWINGS + MANY / 2);
});

it('to find what leads to the concepts of a board, each text and its owner are read once, and the drawings', async () => {
  const { db, rowsRead } = counted();
  const { id } = await current();
  const conceptIds = Array.from({ length: 50 }, (_, index) => `cpt_${index}`);
  await prepareLeading(db, id, conceptIds).all();
  expect(rowsRead()).toBeGreaterThan(3 * MANY);
  expect(rowsRead()).toBeLessThan(3 * MANY + 4 * DRAWINGS + MANY / 2);
});

it('to prepare a change for the search, only what has changed is read', async () => {
  await prepareAllTexts();
  await changeConcept(editor(env.DB), 'cpt_3', { title: 'Overselling' });
  const { db, rowsRead } = counted();
  expect(await searchFor(db, 'overselling')).toMatchObject({ total: 1 });
  // It has searched before it knew that something has changed, and once more afterwards.
  expect(rowsRead()).toBeLessThan(2 * SEARCHED + MANY);
});

// Rows that are written are what the free plan has least of. The old texts are deleted, and the new ones put into their place.
it('to prepare everything for the search in portions, each text is written once', async () => {
  await env.DB.prepare('DELETE FROM search_progress').run();
  const { db, rowsRead, rowsWritten } = counted();
  let portions = 1;
  while (!(await prepareTexts(db))) portions++;
  expect(portions).toBeGreaterThan(10);
  expect(rowsWritten()).toBeLessThan(2 * SEARCHED + 5 * portions);
  expect(rowsRead()).toBeLessThan(20 * SEARCHED);
});

it('for the overview, each record is read once, and once more for each of its topics', async () => {
  const { db, rowsRead } = counted();
  const { topics } = await getOverview(db);
  expect(topics.map(({ concepts }) => concepts)).toEqual(Array(TOPICS).fill(MANY / TOPICS));
  const records = 4 * MANY + DRAWINGS;
  const inTopics = 2 * MANY;
  expect(rowsRead()).toBeLessThan(records + 2 * inTopics + MANY / 2);
});

it.each<[string, (db: D1Database) => Promise<unknown>]>([
  [
    'read a concept with everything',
    (db) => getConcept(db, 'cpt_7', ['document', 'connections', 'boards', 'questions', 'topics']),
  ],
  ['read a question', (db) => getQuestion(db, 'qst_7', ['answer', 'reviews', 'concepts'])],
  [
    'explore the graph',
    (db) => getGraph(db, { of: 'cpt_7', depth: 2, direction: 'any', limit: 60 }),
  ],
  ['create a concept', (db) => addConcept(editor(db), { title: 'New' })],
  ['change a concept', (db) => changeConcept(editor(db), 'cpt_8', { title: 'Changed' })],
  ['write a text', (db) => addText(editor(db), 'cpt_9', { markdown: 'Text' })],
  ['practice a question', (db) => addReview(editor(db), 'qst_11', { confidence: 4 })],
  ['read a board', (db) => getBoard(db, 'brd_11', ['nodes', 'frames', 'connections'])],
  ['rename a board', (db) => changeBoard(editor(db), 'brd_12', { name: 'Renamed' })],
  ['delete a question', (db) => removeQuestion(editor(db), 'qst_20')],
  // With everything that belongs to them, as the app sends it. The database checks all references to them.
  [
    'delete a question in the app',
    (db) => deleteInApp(db, ['questionReviews', 'rev_23'], ['questions', 'qst_23']),
  ],
  [
    'delete a concept in the app',
    (db) =>
      deleteInApp(
        db,
        ['relationships', 'rel_39'],
        ['relationships', 'rel_40'],
        ['boardNodes', 'nod_40'],
        ['questionReviews', 'rev_40'],
        ['questions', 'qst_40'],
        ['concepts', 'cpt_40'],
      ),
  ],
  [
    'read the history of a question',
    async (db) => readHistory(db, (await current()).id, 'questions', 'qst_7'),
  ],
  [
    'find what was deleted elsewhere',
    async (db) => findRecords(db, (await current()).id, [{ table: 'concepts', id: 'first_3' }]),
  ],
  ['open an entry of the trash', async (db) => readEntry(db, (await current()).id, 'step_3')],
])('to %s, only a few rows are read', async (_, act) => {
  const { db, rowsRead } = counted();
  await act(db);
  expect(rowsRead()).toBeGreaterThan(0);
  expect(rowsRead()).toBeLessThan(MANY / 2);
});

it('to list the trash, only what was deleted is read', async () => {
  const { db, rowsRead } = counted();
  const { entries } = await readTrash(db, await current(), undefined);
  expect(entries.flatMap(({ items }) => items.map(({ name }) => name))).toContain('Gone – Gone');
  expect(rowsRead()).toBeLessThan(LOG);
});

// It happens with the first change of each day. When every old change looked through all later ones, a year of work would use up
// what may be read in a day, and the app would stop until the next one.
it('to tidy up once a day, each change is read only a few times', async () => {
  const { id } = await current();
  await env.DB.prepare(
    `INSERT INTO ai_changes (workspace_id, job_id, table_name, record_id, first_revision, revision, data_version, undone)
     SELECT ?1, 'job_1/undo', 'concepts', 'nowhere_' || value, 1, 1, 1, 1 FROM json_each(?2)`,
  )
    .bind(id, JSON.stringify(Array.from({ length: 100 }, (_, index) => index)))
    .run();
  const { db, rowsRead } = counted();
  await db.batch(tidyUp(db, { id, tidied_at: null }));
  expect(rowsRead()).toBeLessThan(10 * LOG);
});
