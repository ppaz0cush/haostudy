import type { TableName } from '@/contract';

/**
 * Reads the database in which versions until December 2026 kept everything. It is never changed or deleted, so the
 * user can go back to the version before, and whatever goes wrong with the import can be repeated.
 */
export const LEGACY_DATABASE = 'haostudy';
const TIMEOUT = 10_000;

export type Rows = Record<string, unknown>[];

export interface LegacyDatabase {
  /** Of the data format. */
  version: number;
  tables: Partial<Record<TableName, Rows>>;
  /** Single records: which workspace it is, and data that was put aside. */
  meta: ReadonlyMap<string, Record<string, unknown>>;
  /** Tables that the browser could not read. */
  unreadable: string[];
}

/** Null when there is none. The browser would create one that does not exist. */
export async function readLegacyDatabase(name: string): Promise<LegacyDatabase | null> {
  const db = await openAsIs(name);
  if (!db) return null;
  try {
    const transaction = db.transaction([...db.objectStoreNames]);
    const unreadable: string[] = [];
    // All tables at the same moment. One that cannot be read does not keep the others from being read.
    const tables = await Promise.all(
      [...db.objectStoreNames].map(async (table): Promise<[string, Rows]> => {
        const request = transaction.objectStore(table).getAll() as IDBRequest<Rows>;
        const rows = await answerOf(request, () => {
          unreadable.push(table);
          return [];
        });
        return [table, rows];
      }),
    );
    const { meta = [], ...others } = Object.fromEntries(tables) as Record<string, Rows>;
    return {
      version: Math.floor(db.version / 10),
      tables: others,
      meta: new Map(meta.map((record) => [String(record.key), record])),
      unreadable,
    };
  } finally {
    db.close();
  }
}

function openAsIs(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    let isMissing = false;
    let isTooLate = false;
    const timer = setTimeout(() => {
      isTooLate = true;
      reject(new Error('Another tab is using the data. Close all other tabs and try again'));
    }, TIMEOUT);
    request.addEventListener('upgradeneeded', () => {
      isMissing = true;
      request.transaction?.abort();
    });
    request.addEventListener('success', () => {
      clearTimeout(timer);
      if (isTooLate) return request.result.close();
      resolve(request.result);
    });
    request.addEventListener('error', () => {
      clearTimeout(timer);
      if (isMissing) resolve(null);
      else reject(request.error);
    });
  });
}

const answerOf = <T>(request: IDBRequest<T>, onError: () => T): Promise<T> =>
  new Promise((resolve) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', (event) => {
      // Otherwise the browser gives up on all other requests, too.
      event.preventDefault();
      resolve(onError());
    });
  });
