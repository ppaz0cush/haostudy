import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { textOf } from '../../documents/read';
import { targetOf } from '../../documents/target';
import type { Env } from '../../env';
import { ApiError } from '../../http/errors';
import { DEFINITIONS } from '../../records/definitions';
import { read } from '../../shared/read';
import { CURRENT_WORKSPACE } from '../../shared/selection';
import { readConcept, readConnection, readKind } from './knowledge';
import { readBoard, readNode, readSubpage, readTopic, readView } from './places';
import { readAttempt, readQuestion, readReview } from './practice';
import { readDrawing, readFile, readTemplate, readText } from './texts';
import type { Reader, Thing } from './thing';

/** How each kind of record is read. The compiler asks for a new one. */
const READERS: Readonly<Record<TableName, Reader>> = {
  concepts: readConcept,
  questions: readQuestion,
  boards: readBoard,
  topics: readTopic,
  subpages: readSubpage,
  relationships: readConnection,
  relationshipTypes: readKind,
  boardNodes: readNode,
  questionReviews: readReview,
  attempts: readAttempt,
  savedViews: readView,
  templates: readTemplate,
  documents: readText,
  drawings: readDrawing,
  attachments: readFile,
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
    const { documentIds: _, ...selections } = targetOf(id);
    const { owner } = textOf(id, await read(env.DB, selections));
    if (owner) return { ...owner, thing: await READERS[owner.table](env, owner.id) };
  }
  return { id, table, thing: await READERS[table](env, id) };
}
