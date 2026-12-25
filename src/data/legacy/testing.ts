import 'fake-indexeddb/auto';
import { isZip, openZip } from '../zip';

/** For tests with the data that earlier versions have left in the browser. */
export const versionOf = (file: string): number => Number(/^version-(\d+)\./.exec(file)?.[1]);

/** The records in a backup exactly as they were written, with their files. */
async function recordsIn(backup: Blob): Promise<Record<string, object[]>> {
  const archive = (await isZip(backup)) ? await openZip(backup) : null;
  const text = await (archive ? await archive.get('data.json')!() : backup).text();
  const { collections, documents, drawings = [], attachments } = JSON.parse(text);
  const bytes = (base64: string) =>
    Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return {
    ...collections,
    documents,
    drawings,
    attachments: await Promise.all(
      attachments.map(async ({ data, path, ...file }: Record<string, string>) => ({
        ...file,
        blob: new Blob([data ? bytes(data) : await archive!.get(path!)!()], {
          type: file.mimeType!,
        }),
      })),
    ),
  };
}

/** The database as the build that made the backup would have left it. */
export async function createLegacyDatabase(
  name: string,
  file: string,
  backup: Blob,
  {
    meta = [],
    records: additional = {},
  }: {
    meta?: object[];
    /** In addition to those in the backup. */
    records?: Record<string, object[]>;
  } = {},
): Promise<void> {
  const { drawings, ...others } = await recordsIn(backup);
  const version = versionOf(file);
  const tables: Record<string, object[]> = {
    ...others,
    ...(version > 1 ? { drawings: drawings! } : {}),
    meta: [{ key: 'workspace', id: 'w1', replacedAt: null }, ...meta],
  };
  for (const [table, list] of Object.entries(additional)) tables[table]?.push(...list);
  const request = indexedDB.open(name, version * 10);
  request.addEventListener('upgradeneeded', () => {
    for (const table of Object.keys(tables)) {
      request.result.createObjectStore(table, { keyPath: table === 'meta' ? 'key' : 'id' });
    }
  });
  await new Promise((resolve, reject) => {
    request.addEventListener('success', resolve);
    request.addEventListener('error', reject);
  });
  const transaction = request.result.transaction(Object.keys(tables), 'readwrite');
  for (const [table, records] of Object.entries(tables)) {
    for (const record of records) transaction.objectStore(table).put(record);
  }
  await new Promise((resolve, reject) => {
    transaction.addEventListener('complete', resolve);
    transaction.addEventListener('error', reject);
  });
  request.result.close();
}
