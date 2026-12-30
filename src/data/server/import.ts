import {
  isContentTable,
  PARENTS_FIRST,
  type StoredRecords,
  type TableName,
  type WireRecord,
  type WorkspaceInfo,
  type WorkspaceSnapshot,
} from '@/contract';
import { isSame } from '@/domain';
import { ServerFailureError, UnsuitableBatchError, type ReplaceOptions } from '../gateway/types';
import { RequestError, type Connection } from './connection';
import { checksumOf, PARALLEL_FILES, uploadFile } from './files';
import { mapInParallel } from '@/shared/lib/parallel';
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
 *
 * What is stored stays when it is interrupted, and the same import goes on there the next time: a large backup needs more
 * than Cloudflare's free plan allows to write in a day.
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
  const files = new Map(snapshot.attachments.map((file) => [file.id, file]));
  const checksums = new Map(
    await mapInParallel(snapshot.attachments, PARALLEL_FILES, async ({ id, blob }) => {
      return [id, await checksumOf(blob)] as const;
    }),
  );
  const tables = PARENTS_FIRST.map((table) => {
    const records = inOrder(table, recordsOf(table)).map((it) =>
      toWire(table, it, checksums.get(it.id)),
    );
    const text = records.length === 0 ? '' : JSON.stringify(records);
    return { table, records, lists: records.filter(hasList), text, size: text.length };
  });
  const content = await checksumOf(new Blob(tables.map(({ table, text }) => table + text)));

  const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
  const sizeOfFiles = (ids: Iterable<string>) =>
    sum([...ids].map((id) => files.get(id)?.blob.size ?? 0));
  const work = sizeOfFiles(files.keys()) + 2 * sum(tables.map(({ size }) => size));
  let done = 0;
  const advance = (size: number) => {
    done += size;
    onProgress(Math.min(1, done / work));
  };

  const send = <T>(path: string, body: object, repeatsFailures = true) =>
    persistently(() => connection.send<T>('POST', path, body), repeatsFailures);
  const read = (table: TableName) => persistently(() => readTable(connection, id, table));

  const { id } = await send<{ id: string }>('/workspaces', { source: source ?? null, content });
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
  let stored = 0;
  try {
    // Empty, unless an earlier attempt was interrupted.
    const earlier = new Map(
      await mapInParallel(PARENTS_FIRST, PARALLEL_REQUESTS, async (table) => {
        const found: readonly { id: string }[] = await read(table);
        return [table, new Map(found.map((record) => [record.id, record]))] as const;
      }),
    );
    for (const part of ['records', 'lists'] as const) {
      for (const { table, [part]: all, size } of tables) {
        const finish = (records: readonly WireRecord[]) => {
          stored += records.length;
          if (part === 'records') advance((size * records.length) / all.length);
        };
        const { missing = [], found = [] } = Object.groupBy(all, (record) => {
          const before = earlier.get(table)?.get(record.id);
          const isStored = part === 'records' ? before : isSame(before, record);
          return isStored ? 'found' : 'missing';
        });
        if (found.length > 0) finish(found);
        if (part === 'records') advance(sizeOfFiles(found.map((record) => record.id)));
        const isFile = table === 'attachments';
        // Files are noted as soon as they are there, or all of them would be sent again after an interruption.
        // And a subpage can be in another one, which has to be there before.
        const parallel = isFile || table === 'subpages' ? 1 : PARALLEL_REQUESTS;
        await mapInParallel(portionsOf(missing), parallel, async (records) => {
          if (isFile) {
            await mapInParallel(records, PARALLEL_FILES, async (record) => {
              const file = files.get(record.id)!;
              await persistently(() => uploadFile(connection, file));
              advance(file.blob.size);
            });
          }
          await store(table, part, records);
          finish(records);
        });
      }
    }
    await mapInParallel(tables, PARALLEL_REQUESTS, async ({ table, size }) => {
      requireSame(table, recordsOf(table), await read(table));
      advance(size);
    });
    const counts = tables.map(({ table, records }) => [table, records.length]);
    await send(pathOf(id, 'activate'), { counts: Object.fromEntries(counts) });
  } catch (error) {
    // Another tab may have finished the same import, or only the last answer got lost.
    const current = await connection.get<WorkspaceInfo>('/workspace').catch(() => null);
    if (current?.id === id) return id;
    const code = error instanceof RequestError ? error.code : null;
    // Going on with something that is not as it should be would fail again, and a full database needs the space.
    if (error instanceof UnsuitableBatchError || code === 'storage_full') {
      await connection.send('DELETE', pathOf(id)).catch(console.warn);
    }
    if (code !== 'quota') throw error;
    const total = sum(tables.map(({ records, lists }) => records.length + lists.length));
    const percent = Math.floor((100 * stored) / total);
    throw new RequestError(
      'quota',
      `${(error as Error).message}. ${percent}% of it is stored already. Do the same again then, and it goes on from there`,
    );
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

/** Records that others of the same table refer to come first. */
const inOrder = <T extends { id: string }>(
  table: TableName,
  records: readonly T[],
): readonly T[] =>
  table === 'subpages' ? records.toSorted((a, b) => depthOf(a) - depthOf(b)) : records;
const depthOf = (record: object) => ('parentId' in record && record.parentId ? 1 : 0);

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
  throw new UnsuitableBatchError(
    `The server did not store everything as it is: ${different.length} of ${records.length} ${table}, for example ${first!.id}`,
  );
}
