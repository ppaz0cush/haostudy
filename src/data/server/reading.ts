import {
  isContentTable,
  type Delta,
  type FoundRecord,
  type Position,
  type RecordPage,
  type StartOver,
  type StoredRecords,
  type TableName,
  type WireRecord,
} from '@/contract';
import type { Id } from '@/domain';
import { ServerFailureError, type FoundChange, type RemoteDelta } from '../gateway/types';
import type { Connection } from './connection';
import { fromWire } from './wire';

/** The server has little time for one answer. */
const PAGE = 1000;
/** Documents and drawings can be large. */
const CONTENT_PAGE = 50;
const MAX_LOOKUP = 200;
/** Others cannot save this often while something is read. */
const MAX_ROUNDS = 10;

export const pathOf = (workspaceId: string, ...rest: string[]): string =>
  `/workspaces/${[workspaceId, ...rest].map(encodeURIComponent).join('/')}`;

/** Every record of a table. Files come without their content. */
export async function readTable<K extends TableName>(
  connection: Connection,
  workspaceId: string,
  table: K,
): Promise<StoredRecords[K][]> {
  let limit = isContentTable(table) ? CONTENT_PAGE : PAGE;
  const records: WireRecord[] = [];
  for (let after: Id | null = ''; after !== null;) {
    const query = new URLSearchParams({ after, limit: String(limit) });
    try {
      const page: RecordPage = await connection.get(
        `${pathOf(workspaceId, 'records', table)}?${query}`,
      );
      for (const record of page.records) records.push(record);
      after = page.next;
    } catch (error) {
      // Smaller pages may be possible.
      if (!(error instanceof ServerFailureError) || limit === 1) throw error;
      limit = Math.ceil(limit / 10);
    }
  }
  return records.map((record) => fromWire(table, record) as StoredRecords[K]);
}

/** What has changed since a position; null when everything has to be loaded again. */
export async function readChanges(
  connection: Connection,
  workspaceId: string,
  { revision, head }: Position,
): Promise<RemoteDelta | null> {
  const query = new URLSearchParams({ revision: String(revision), head });
  return toDelta(await connection.get(`${pathOf(workspaceId, 'changes')}?${query}`));
}

export function toDelta(answer: Delta | StartOver): RemoteDelta | null {
  if ('reload' in answer) return null;
  const { revision, head, changes } = answer;
  return {
    position: { revision, head },
    changes: changes.map(({ value, ...change }) =>
      value === undefined ? change : { ...change, value: value && fromWire(change.table, value) },
    ),
  };
}

export async function lookUp(
  connection: Connection,
  workspaceId: string,
  records: readonly { table: TableName; id: Id }[],
): Promise<FoundChange[]> {
  const found: FoundRecord[] = [];
  let limit = MAX_LOOKUP;
  for (let start = 0; start < records.length;) {
    const part = records.slice(start, start + limit).map(({ table, id }) => ({ table, id }));
    try {
      const answer = await connection.send<{ records: FoundRecord[] }>(
        'POST',
        pathOf(workspaceId, 'lookup'),
        { records: part },
      );
      found.push(...answer.records);
      start += part.length;
    } catch (error) {
      // They come with their content, which can be long texts. Fewer at once may be possible.
      if (!(error instanceof ServerFailureError) || limit === 1) throw error;
      limit = Math.ceil(limit / 10);
    }
  }
  return found.map(
    ({ value, ...record }) =>
      ({ ...record, value: value && fromWire(record.table, value) }) as FoundChange,
  );
}

type Tables<K extends TableName> = { [T in K]: StoredRecords[T][] };

/**
 * Tables as they were at one moment. Each request is answered on its own, so what others have saved while the tables
 * were read is fetched afterwards. Null when that was not possible, because too much has changed.
 */
export async function readTogether<K extends TableName>(
  connection: Connection,
  workspaceId: string,
  since: Position,
  names: readonly K[],
): Promise<{ position: Position; tables: Tables<K> } | null> {
  const lists = await Promise.all(
    names.map(async (name) => [name, await readTable(connection, workspaceId, name)]),
  );
  const tables = Object.fromEntries(lists) as Tables<K>;
  return bringUpToDate(connection, workspaceId, since, tables);
}

/** Adds what was saved after a position to tables from that time. Null when everything has to be loaded again. */
export async function bringUpToDate<K extends TableName>(
  connection: Connection,
  workspaceId: string,
  since: Position,
  outdated: Tables<K>,
): Promise<{ position: Position; tables: Tables<K> } | null> {
  const tables = new Map(
    (Object.entries(outdated) as [K, StoredRecords[K][]][]).map(([name, records]) => [
      name,
      new Map(records.map((record) => [record.id, record])),
    ]),
  );
  let position = since;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const delta = await readChanges(connection, workspaceId, position);
    if (!delta) return null;
    const changes = delta.changes.filter(({ table }) => tables.has(table as K));
    const withoutValue = changes.filter(({ value }) => value === undefined);
    const found = [
      ...changes.filter(({ value }) => value !== undefined),
      ...(await lookUp(connection, workspaceId, withoutValue)),
    ];
    for (const { table, id, value } of found) {
      const records = tables.get(table as K);
      if (value) records?.set(id, value as StoredRecords[K]);
      else records?.delete(id);
    }
    position = delta.position;
    // Content that was looked up may be newer than the rest, and then the next answer says so.
    if (withoutValue.length === 0) {
      const lists = [...tables].map(([name, records]) => [name, [...records.values()]]);
      return { position, tables: Object.fromEntries(lists) as Tables<K> };
    }
  }
  return null;
}
