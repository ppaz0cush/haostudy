import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import {
  PARENTS_FIRST,
  type StoredRecords,
  type TableName,
  type WireRecord,
  type WireRecords,
} from '@/contract';
import { fromWire } from '@/data/server/wire';
import { DEFINITIONS, type Field } from '../../server/records/definitions.ts';
import { quoteName } from './tables.ts';

type Row = Record<string, SQLOutputValue>;
type Parts = Extract<Field, { kind: 'ids' | 'parts' }>;

/** Everything in one workspace, as the API sends it. */
export type WireTables = { [T in TableName]: WireRecords[T][] };

export interface WorkspaceRow {
  id: string;
  status: 'importing' | 'current' | 'kept';
  createdAt: string;
  keptAt: string | null;
}

export const readWorkspaces = (db: DatabaseSync): WorkspaceRow[] =>
  (
    db
      .prepare(
        `SELECT id, status, created_at AS createdAt, kept_at AS keptAt FROM workspaces
         ORDER BY status = 'current' DESC, created_at DESC`,
      )
      .all() as unknown as WorkspaceRow[]
  ).map((row) => ({ ...row }));

/**
 * The records are put together here and not by SQLite, as on the server, because SQLite in Node rounds numbers when
 * it writes them as JSON. A concept on a board would move by a trillionth of a pixel with every backup.
 */
export const readRecords = (db: DatabaseSync, workspaceId: string): WireTables =>
  Object.fromEntries(
    PARENTS_FIRST.map((table) => [table, readTable(db, workspaceId, table)]),
  ) as unknown as WireTables;

function readTable(db: DatabaseSync, workspaceId: string, name: TableName): WireRecord[] {
  const { table, fields } = DEFINITIONS[name];
  const rows = db
    .prepare(`SELECT * FROM ${quoteName(table)} WHERE workspace_id = ? ORDER BY id`)
    .all(workspaceId);
  const readers = Object.entries(fields).map(
    ([field, definition]) => [field, readerOf(db, workspaceId, definition)] as const,
  );
  return rows.map(
    (row) => Object.fromEntries(readers.map(([field, read]) => [field, read(row)])) as WireRecord,
  );
}

function readerOf(db: DatabaseSync, workspaceId: string, field: Field): (row: Row) => unknown {
  if ('column' in field) {
    const { kind, column } = field;
    if (kind === 'boolean') return (row) => row[column] !== 0;
    return kind === 'json' ? (row) => JSON.parse(String(row[column])) : (row) => row[column];
  }
  const lists = Map.groupBy(readLists(db, workspaceId, field), (item) => item[field.owner]);
  return (row) =>
    (lists.get(row.id) ?? []).map((item) =>
      field.kind === 'ids'
        ? item[field.item]
        : Object.fromEntries(
            Object.entries(field.columns).map(([name, column]) => [name, item[column]]),
          ),
    );
}

const readLists = (db: DatabaseSync, workspaceId: string, { table, owner }: Parts): Row[] =>
  db
    .prepare(
      `SELECT * FROM ${quoteName(table)} WHERE workspace_id = ? ORDER BY ${quoteName(owner)}, position`,
    )
    .all(workspaceId);

/** The records as the app has them, without the content of files. */
export const readStored = <T extends TableName>(records: WireTables, table: T) =>
  records[table].map((record) => fromWire(table, record)) as (T extends 'attachments'
    ? Omit<StoredRecords['attachments'], 'blob'>
    : StoredRecords[T])[];
