import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { findText } from '../../documents/read';
import type { Env } from '../../env';
import { ApiError } from '../../http/errors';
import { DEFINITIONS } from '../../records/definitions';
import { readRecord } from '../../shared/read';
import { CURRENT_WORKSPACE } from '../../shared/selection';
import { readConcept, readConnection, readKind } from './knowledge';
import { readBoard, readFrame, readNode, readSubpage, readTopic, readView } from './places';
import { readAttempt, readQuestion, readReview } from './practice';
import { readDrawing, readFile, readTemplate, readText } from './texts';
import type { Reader, Thing } from './thing';

/** What only Tech and Life have. Package E says more about it (docs/redesign/design.md). */
const readPlain =
  (table: TableName): Reader =>
  async ({ DB: db }, id) => {
    const { value } = await readRecord(db, table, id);
    return { title: 'name' in value ? value.name : '', text: '', path: '/', fields: { ...value } };
  };

/** How each kind of record is read. The compiler asks for a new one. */
const READERS: Readonly<Record<TableName, Reader>> = {
  concepts: readConcept,
  questions: readQuestion,
  boards: readBoard,
  topics: readTopic,
  subpages: readSubpage,
  relationships: readConnection,
  relationshipTypes: readKind,
  boardFrames: readFrame,
  boardNodes: readNode,
  questionReviews: readReview,
  attempts: readAttempt,
  savedViews: readView,
  templates: readTemplate,
  documents: readText,
  drawings: readDrawing,
  attachments: readFile,
  fields: readPlain('fields'),
  choices: readPlain('choices'),
  folders: readPlain('folders'),
  tableViews: readPlain('tableViews'),
  practiceResults: readPlain('practiceResults'),
};

const TABLES = Object.keys(READERS) as TableName[];

/**
 * Of which kind it is. An id does not have to tell: those of the examples and of what was imported can have any form.
 */
export async function tableOf(db: D1Database, id: Id): Promise<TableName | null> {
  const cases = TABLES.map(
    (table) => `WHEN EXISTS (
      SELECT 1 FROM ${DEFINITIONS[table].table} WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1
    ) THEN '${table}'`,
  );
  const sql = `SELECT CASE ${cases.join(' ')} END AS found`;
  return (await db.prepare(sql).bind(id).first<{ found: TableName | null }>())!.found;
}

interface Found {
  id: Id;
  table: TableName;
  thing: Thing;
}

export async function readThing(env: Env, id: Id): Promise<Found> {
  const table = await tableOf(env.DB, id);
  if (!table) {
    throw new ApiError(
      'not_found',
      `Nothing in HaoStudy has the id "${id}". search finds things by their words. If this was deleted, list_trash has it, and get_history what it was`,
    );
  }
  if (table === 'documents') {
    // A text is read together with what it belongs to.
    const { owner } = await findText(env.DB, id);
    if (owner) return { ...owner, thing: await READERS[owner.table](env, owner.id) };
  }
  return { id, table, thing: await READERS[table](env, id) };
}
