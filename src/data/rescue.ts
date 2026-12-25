import { COLLECTION_NAMES } from '@/domain';
import { readBackup, writeBackup, type Backup } from './backup';
import type { UnsavedChange, WorkspaceSnapshot } from './gateway/types';
import { applyChanges } from './merge';
import { currentSchemaVersion, migrateChange, MIGRATIONS } from './migrations';
import { journal, type JournalEntry } from './persistence/journal';

const TIMEOUT = 10_000;
const CONTENT = ['documents', 'drawings', 'attachments'];

export interface Rescue extends Backup {
  /** Data that was put aside. It stays in the browser and is not part of the file. */
  hasEarlierData: boolean;
}

/**
 * The current data in the browser's database as a backup file, for when the app cannot start or breaks.
 * It is read without the rest of the data layer and in the version it has, which may be a newer one.
 */
export async function rescueData(name = 'haostudy'): Promise<Rescue> {
  const db = await openAsIs(name);
  const version = Math.floor(db.version / 10);
  const { tables, unreadable, workspaceId, hasEarlierData } = await readDatabase(db);
  db.close();
  const { documents = [], drawings = [], attachments = [] } = tables;
  const stored = {
    collections: Object.fromEntries([
      ...COLLECTION_NAMES.map((table) => [table, []]),
      // A newer version may have more of them.
      ...Object.entries(tables).filter(([table]) => !CONTENT.includes(table)),
    ]),
    documents,
    drawings,
    attachments,
  } as unknown as WorkspaceSnapshot;
  const unsaved = journal.readRaw();
  const changes = unsaved.flatMap(({ text }) => readChanges(text, workspaceId, version));
  let failures = 0;
  const snapshot = applyChanges(stored, changes, () => failures++);
  const { file, missingFiles } = await writeBackup(
    snapshot,
    version,
    unsaved.map(({ text }, index) => ({
      path: `unsaved/${index + 1}.json`,
      content: new Blob([text]),
    })),
  );
  const problems = [
    ...(unreadable.length > 0 ? [`This part could not be read: ${unreadable.join(', ')}`] : []),
    ...(failures > 0
      ? [
          `${failures} unsaved ${failures === 1 ? 'change does' : 'changes do'} not fit to the stored data, which is damaged there`,
        ]
      : []),
    ...(await findObstacle(file, version)),
  ];
  return { file, problem: problems.join('. ') || null, missingFiles, hasEarlierData };
}

/** Why this version could not restore the file. Data of a newer version is not its business. */
async function findObstacle(file: Blob, version: number): Promise<string[]> {
  if (version > currentSchemaVersion()) return [];
  try {
    await readBackup(file);
    return [];
  } catch (error) {
    return [error instanceof Error ? error.message : String(error)];
  }
}

/**
 * Opens the database in the version it has. The browser would create one that does not exist, and
 * the app would take that for data of its first version.
 */
function openAsIs(name: string): Promise<IDBDatabase> {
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
      const db = request.result;
      if (isTooLate) return db.close();
      // Another tab must be able to upgrade the data at any time.
      db.addEventListener('versionchange', () => db.close());
      resolve(db);
    });
    request.addEventListener('error', () => {
      clearTimeout(timer);
      reject(isMissing ? new Error('There is no data in this browser') : request.error);
    });
  });
}

type Rows = Record<string, unknown>[];

const answerOf = <T>(request: IDBRequest<T>, onError: () => T): Promise<T> =>
  new Promise((resolve) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', (event) => {
      // Otherwise the browser gives up on all other requests, too.
      event.preventDefault();
      resolve(onError());
    });
  });

/** All tables at the same moment. One that cannot be read does not keep the others from being saved. */
async function readDatabase(db: IDBDatabase) {
  const transaction = db.transaction([...db.objectStoreNames]);
  const unreadable: string[] = [];
  const read = async (name: string): Promise<[string, Rows]> => {
    const rows = await answerOf<Rows>(transaction.objectStore(name).getAll(), () => {
      unreadable.push(name);
      return [];
    });
    return [name, rows];
  };
  // The other records in there are earlier data, which can be many times as large as the current one.
  const meta = transaction.objectStore('meta');
  const [workspace, keys, ...tables] = await Promise.all([
    answerOf<{ id?: string } | undefined>(meta.get('workspace'), () => undefined),
    answerOf(meta.getAllKeys(), () => []),
    ...[...db.objectStoreNames].filter((name) => name !== 'meta').map(read),
  ]);
  return {
    tables: Object.fromEntries(tables) as Record<string, Rows | undefined>,
    unreadable,
    workspaceId: workspace?.id,
    hasEarlierData: keys.some((key) => /^(kept:|previous$)/.test(String(key))),
  };
}

/** Unsaved changes in the version of the stored data, as far as they can be brought there. */
function readChanges(text: string, workspaceId: unknown, version: number): UnsavedChange[] {
  try {
    const entry = JSON.parse(text) as JournalEntry;
    const isOurs = (entry.workspaceId ?? workspaceId) === workspaceId;
    const isKnown = entry.version === version || version <= currentSchemaVersion();
    if (!isOurs || !isKnown || entry.version > version) return [];
    const migrations = MIGRATIONS.filter((migration) => migration.version <= version);
    return entry.entries.map((change) => migrateChange(change, entry.version, migrations));
  } catch {
    return [];
  }
}
