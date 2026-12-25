import { env } from 'cloudflare:workers';
import { beforeAll, expect, it } from 'vitest';
import type { RecordChange, TableName, WireRecord } from '@/contract';
import { addNodes } from '../boards/nodes';
import { addConcept, changeConcept, getConcept } from '../concepts/concepts';
import { addConnection } from '../connections/connections';
import { addText } from '../documents/documents';
import { getGraph } from '../graph/graph';
import { getQuestion, removeQuestion } from '../questions/questions';
import { addReview } from '../questions/reviews';
import { startProgram } from '../testing/program';
import { saveChanges } from '../workspaces/save';
import { describeCurrentWorkspace } from '../workspaces/workspaces';
import type { Editor } from './edit';

/**
 * D1 is paid by the rows that it reads, and it reads all records of a kind unless a query names its index. So there
 * are many records here that none of the requests needs.
 */
const MANY = 400;
const dates = { createdAt: '2026-01-02T03:04:05.678Z', updatedAt: '2026-01-02T03:04:05.678Z' };

const each = (table: TableName, make: (index: number) => WireRecord): RecordChange[] =>
  Array.from({ length: MANY }, (_, index) => {
    const value = make(index);
    return { table, id: value.id, value };
  });

beforeAll(async () => {
  const program = await startProgram();
  await program.store([
    ...each('concepts', (index) => ({
      id: `cpt_${index}`,
      title: `Concept ${index}`,
      description: '',
      topicIds: [],
      status: 'new',
      priority: 'medium',
      references: [],
      documentId: null,
      archivedAt: null,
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
      ...dates,
    })),
    ...each('questions', (index) => ({
      id: `qst_${index}`,
      title: `Question ${index}`,
      note: '',
      topicIds: [],
      conceptIds: [`cpt_${index}`],
      status: 'new',
      priority: 'medium',
      answerDocumentId: null,
      difficulty: 'medium',
      confidence: 3,
      reviewCount: 1,
      lastReviewedAt: dates.createdAt,
      archivedAt: null,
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
      topicIds: [],
      hiddenRelationshipIds: [],
      datesSetAt: null,
      ...dates,
    })),
    ...each('boardNodes', (index) => ({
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
});

/** The database, and how many rows it has read. */
function counted() {
  let rows = 0;
  const db: Pick<D1Database, 'prepare' | 'batch'> = {
    prepare: (sql) => env.DB.prepare(sql),
    batch: async <T>(statements: D1PreparedStatement[]) => {
      const results = await env.DB.batch<T>(statements);
      for (const { meta } of results) rows += meta.rows_read;
      return results;
    },
  };
  return { db: db as D1Database, rowsRead: () => rows };
}

const editor = (db: D1Database): Editor => ({
  db,
  actor: 'key: Test',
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
  [
    'connect two concepts',
    (db) =>
      addConnection(editor(db), { sourceId: 'cpt_10', kindId: 'rlt_related', targetId: 'cpt_30' }),
  ],
  ['practice a question', (db) => addReview(editor(db), 'qst_11', { confidence: 4 })],
  ['put a concept on a board', (db) => addNodes(editor(db), 'brd_12', [{ conceptId: 'cpt_13' }])],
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
])('to %s, only a few rows are read', async (_, act) => {
  const { db, rowsRead } = counted();
  await act(db);
  expect(rowsRead()).toBeGreaterThan(0);
  expect(rowsRead()).toBeLessThan(MANY / 2);
});
