import {
  isContentTable,
  PARENTS_FIRST,
  type StoredRecords,
  type TableName,
  type WireRecord,
  type WorkspaceSnapshot,
} from '@/contract';
import { ServerFailureError, type ReplaceOptions } from '../gateway/types';
import { isSame } from '../merge';
import { RequestError, type Connection } from './connection';
import { PARALLEL_FILES, uploadFile } from './files';
import { mapInParallel } from './parallel';
import { pathOf, readTable } from './reading';
import { repairText, toWire } from './wire';

/** The server has little time for one request, but can work on several. */
const MAX_RECORDS = 250;
const MAX_CHARACTERS = 250_000;
const PARALLEL_REQUESTS = 4;
const ATTEMPTS = 4;

/**
 * Fills a new workspace with everything in a snapshot, reads it back, and only makes it the current one if nothing
 * is missing or different. Until then, nobody sees anything of it, and a failure changes nothing.
 */
export async function importSnapshot(
  connection: Connection,
  snapshot: WorkspaceSnapshot,
  { source, onProgress = () => {} }: ReplaceOptions = {},
): Promise<string> {
  const recordsOf = (table: TableName): readonly StoredRecords[TableName][] =>
    table === 'attachments' || isContentTable(table)
      ? snapshot[table]
      : snapshot.collections[table];
  const sizeOf = (records: readonly unknown[]) =>
    records.length === 0 ? 0 : JSON.stringify(records).length;
  const sizes = new Map(PARENTS_FIRST.map((table) => [table, sizeOf(recordsOf(table))]));
  const sizeOfFiles = snapshot.attachments.reduce((sum, { blob }) => sum + blob.size, 0);
  const sizeOfRecords = [...sizes.values()].reduce((sum, size) => sum + size, 0);
  let done = 0;
  const advance = (size: number) => {
    done += size;
    onProgress(Math.min(1, done / (sizeOfFiles + 2 * sizeOfRecords)));
  };

  const send = <T>(path: string, body: object, repeatsFailures = true) =>
    persistently(() => connection.send<T>('POST', path, body), repeatsFailures);

  const checksums = new Map(
    await mapInParallel(snapshot.attachments, PARALLEL_FILES, async (file) => {
      const checksum = await persistently(() => uploadFile(connection, file));
      advance(file.blob.size);
      return [file.id, checksum] as const;
    }),
  );
  const { id } = await send<{ id: string }>('/workspaces', { source: source ?? null });
  const store = async (table: TableName, part: Part, records: WireRecord[]): Promise<void> => {
    try {
      await send(pathOf(id, 'import'), { table, part, records }, records.length === 1);
    } catch (error) {
      if (!(error instanceof ServerFailureError) || records.length === 1) throw error;
      // It was too much for the server.
      const middle = Math.ceil(records.length / 2);
      await store(table, part, records.slice(0, middle));
      await store(table, part, records.slice(middle));
    }
  };
  try {
    for (const part of ['records', 'lists'] as const) {
      for (const table of PARENTS_FIRST) {
        const all = recordsOf(table).map((it) => toWire(table, it, checksums.get(it.id)));
        const portions = portionsOf(part === 'lists' ? all.filter(hasList) : all);
        await mapInParallel(portions, PARALLEL_REQUESTS, async (records) => {
          await store(table, part, records);
          if (part === 'records') advance((sizes.get(table)! * records.length) / all.length);
        });
      }
    }
    await mapInParallel(PARENTS_FIRST, PARALLEL_REQUESTS, async (table) => {
      const stored = await persistently(() => readTable(connection, id, table));
      requireSame(table, recordsOf(table), stored);
      advance(sizes.get(table)!);
    });
    const counts = PARENTS_FIRST.map((table) => [table, recordsOf(table).length]);
    await send(pathOf(id, 'activate'), { counts: Object.fromEntries(counts) });
  } catch (error) {
    // The server refuses to delete it if it is in use, which happens when only the last answer got lost. What is
    // left behind otherwise is removed later.
    connection.send('DELETE', pathOf(id)).catch(console.warn);
    throw error;
  }
  return id;
}

/**
 * An import takes long, so it has to survive a short interruption. Everything it does can be repeated. When the server
 * itself has failed, there may be a better way than to ask for the same again.
 */
async function persistently<T>(task: () => Promise<T>, repeatsFailures = true): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await task();
    } catch (error) {
      const mayPass =
        error instanceof RequestError
          ? error.code === 'unavailable'
          : error instanceof ServerFailureError
            ? repeatsFailures
            : (error as Error).constructor === Error;
      if (!mayPass || attempt === ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

type Part = 'records' | 'lists';

/** Lists are stored on their own, after all records that they can refer to. */
const hasList = (record: WireRecord): boolean =>
  Object.values(record).some((value) => Array.isArray(value) && value.length > 0);

function portionsOf(records: readonly WireRecord[]): WireRecord[][] {
  const portions: WireRecord[][] = [];
  let size = Number.POSITIVE_INFINITY;
  for (const record of records) {
    const characters = JSON.stringify(record).length;
    if (size + characters > MAX_CHARACTERS || portions.at(-1)?.length === MAX_RECORDS) {
      portions.push([]);
      size = 0;
    }
    portions.at(-1)!.push(record);
    size += characters;
  }
  return portions;
}

/** Fails when a record is not stored exactly as it is. */
function requireSame(
  table: TableName,
  records: readonly StoredRecords[TableName][],
  readBack: readonly StoredRecords[TableName][],
): void {
  const stored = new Map(readBack.map((record) => [record.id, record]));
  const different = records.filter((record) => {
    const { blob: _, ...expected } = record as { id: string; blob?: Blob };
    const found = stored.get(record.id);
    return !found || !(isSame(found, expected) || isSame(repairText(found), repairText(expected)));
  });
  if (different.length === 0) return;
  const [first] = different;
  throw new Error(
    `The server did not store everything as it is: ${different.length} of ${records.length} ${table}, for example ${first!.id}`,
  );
}
