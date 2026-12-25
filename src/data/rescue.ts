import { COLLECTION_NAMES, nowIso } from '@/domain';
import { writeBackup, type Backup } from './backup';
import type { UnsavedChange, WorkspaceSnapshot } from './gateway/types';
import { applyChanges } from './merge';
import { currentSchemaVersion, migrateChange, MIGRATIONS } from './migrations';
import { journal, type JournalEntry } from './persistence/journal';

const TIMEOUT = 10_000;
const CONTENT = ['documents', 'drawings', 'attachments', 'meta'];

/**
 * Everything in the browser's database as a backup file, for when the app cannot start or breaks. It is
 * read without the rest of the data layer and in the version it has, which may be a newer one.
 */
export async function rescueData(name = 'haostudy'): Promise<Backup> {
  const at = nowIso();
  const db = await openAsIs(name);
  const version = Math.floor(db.version / 10);
  const { tables, unreadable } = await readTables(db);
  db.close();
  const workspace = tables.meta?.find(({ key }) => key === 'workspace');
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
  const changes = unsaved.flatMap(({ text }) => readChanges(text, workspace?.id, version));
  const snapshot = applyChanges(stored, changes);
  const file = await writeBackup(
    snapshot,
    version,
    unsaved.map(({ text }, index) => ({
      path: `unsaved/${index + 1}.json`,
      content: new Blob([text]),
    })),
  );
  const problem =
    unreadable.length > 0 ? `This part could not be read: ${unreadable.join(', ')}` : null;
  return { file, at, problem, missingFiles: [] };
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

/** All tables at the same moment. One that cannot be read does not keep the others from being saved. */
async function readTables(db: IDBDatabase) {
  const names = [...db.objectStoreNames];
  const transaction = db.transaction(names);
  const unreadable: string[] = [];
  const tables = await Promise.all(
    names.map(
      (name) =>
        new Promise<[string, Rows]>((resolve) => {
          const request = transaction.objectStore(name).getAll();
          request.addEventListener('success', () => resolve([name, request.result]));
          request.addEventListener('error', (event) => {
            event.preventDefault();
            unreadable.push(name);
            resolve([name, []]);
          });
        }),
    ),
  );
  return { tables: Object.fromEntries(tables) as Record<string, Rows | undefined>, unreadable };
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
