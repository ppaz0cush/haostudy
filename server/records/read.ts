import type { FoundRecord, TableName } from '@/contract';
import type { Id } from '@/domain';
import { DEFINITIONS } from './definitions';
import { SQL } from './statements';

export interface StoredRecord {
  id: Id;
  revision: number;
  /** JSON, made by the database. Parsing it only to write it again would waste the time a request has. */
  record: string;
}

export const readRecords = async (
  db: D1Database,
  workspaceId: string,
  table: TableName,
  ids: readonly Id[],
): Promise<StoredRecord[]> => {
  const { results } = await db
    .prepare(SQL[table].read)
    .bind(workspaceId, JSON.stringify(ids))
    .all<StoredRecord>();
  return results;
};

/** The records of a table in the order of their ids. */
export const readPage = async (
  db: D1Database,
  workspaceId: string,
  table: TableName,
  after: Id,
  limit: number,
): Promise<{ records: StoredRecord[]; next: Id | null }> => {
  const { results } = await db
    .prepare(SQL[table].page)
    .bind(workspaceId, after, limit)
    .all<StoredRecord>();
  return { records: results, next: results.length === limit ? results.at(-1)!.id : null };
};

/** Records as they are now, and which batch wrote or deleted them. */
export async function findRecords(
  db: D1Database,
  workspaceId: string,
  wanted: readonly { table: TableName; id: Id }[],
): Promise<string> {
  const byTable = [...Map.groupBy(wanted, ({ table }) => table)];
  const batchOf = (id: string, condition: string, index = '') =>
    `(SELECT c.batch_id FROM changes c ${index} WHERE c.workspace_id = ?1 AND c.table_name = ?3 AND c.record_id = ${id} AND ${condition} LIMIT 1)`;
  const deletion = batchOf(
    'r.value',
    "c.kind = 'delete' ORDER BY c.revision DESC",
    'INDEXED BY changes_deletions',
  );
  const latest = batchOf('t.id', "c.revision = t.revision AND c.kind <> 'lost'");
  const results = await db.batch<{ id: Id; batch: string | null; record: string | null }>(
    byTable.map(([table, group]) =>
      db
        .prepare(
          `SELECT r.value AS id, iif(t.id IS NULL, NULL, ${SQL[table].record}) AS record,
             iif(t.id IS NULL, ${deletion}, ${latest}) AS batch
           FROM json_each(?2) r LEFT JOIN ${DEFINITIONS[table].table} t ON t.workspace_id = ?1 AND t.id = r.value`,
        )
        .bind(workspaceId, JSON.stringify(group.map(({ id }) => id)), table),
    ),
  );
  const found = results.flatMap(({ results: rows }, index) =>
    rows.map(({ id, batch, record }) => {
      const about: Omit<FoundRecord, 'value'> = { table: byTable[index]![0], id, batch };
      return `${JSON.stringify(about).slice(0, -1)},"value":${record ?? 'null'}}`;
    }),
  );
  return `{"records":[${found.join(',')}]}`;
}
