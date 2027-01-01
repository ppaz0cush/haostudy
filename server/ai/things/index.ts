import type { TableName } from '@/contract';
import type { Id } from '@/domain';
import { findText } from '../../documents/read';
import type { Env } from '../../env';
import { ApiError } from '../../http/errors';
import { DEFINITIONS } from '../../records/definitions';
import { CURRENT_WORKSPACE } from '../../shared/selection';
import {
  readChoice,
  readConcept,
  readField,
  readLine,
  readLineKind,
  readResult,
  readTopic,
} from './knowledge';
import { readFolder, readTableView } from './tables';
import { readDrawing, readFile, readText } from './texts';
import type { Reader, Thing } from './thing';

/** How each kind of record is read. The compiler asks for a new one. */
const READERS: Readonly<Record<TableName, Reader>> = {
  concepts: readConcept,
  topics: readTopic,
  fields: readField,
  choices: readChoice,
  folders: readFolder,
  tableViews: readTableView,
  relationships: readLine,
  relationshipTypes: readLineKind,
  practiceResults: readResult,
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
      `Nothing in HaoStudy has the id "${id}". search finds things by their words. If this was deleted, list_trash has it, and get_history what it was. Pages of Render are in list_render_pages`,
    );
  }
  if (table === 'documents') {
    // A text is read together with what it belongs to.
    const { owner } = await findText(env.DB, id);
    if (owner) return { ...owner, thing: await READERS[owner.table](env, owner.id) };
  }
  return { id, table, thing: await READERS[table](env, id) };
}
