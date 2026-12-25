import { Dexie, type Transaction } from 'dexie';
import { COLLECTION_NAMES } from '@/domain';
import {
  currentSchemaVersion,
  INITIAL_SCHEMA_VERSION,
  INITIAL_TABLES,
  type Migration,
} from '../migrations';
import { keepWorkspace } from './kept-workspaces';
import {
  CONTENT_TABLES,
  NewerDataError,
  UpgradeError,
  type StoredRecords,
  type TableName,
  type WorkspaceSnapshot,
} from './types';

export const TABLES: readonly TableName[] = [...COLLECTION_NAMES, ...CONTENT_TABLES, 'attachments'];

export interface DatabaseOptions {
  name?: string;
  migrations?: readonly Migration[];
  /** Called when a newer version of the app needs this tab to let go of the database. */
  onOutdated?: () => void;
  /** Called when another tab does not let go of the database, although this one has to upgrade it. */
  onBlocked?: () => void;
}

/** Opened with the first use. That is when the data is upgraded, or refused. */
export function openDatabase({
  name = 'haostudy',
  migrations = [],
  onOutdated,
  onBlocked,
}: DatabaseOptions): Dexie {
  const db = new Dexie(name);
  // Metadata is filtered in memory, so records only need their primary key.
  db.version(INITIAL_SCHEMA_VERSION).stores({
    ...Object.fromEntries(INITIAL_TABLES.map((table) => [table, 'id'])),
    meta: 'key',
  });
  /** Dexie may try again after a failure, and all versions of one attempt share a transaction. */
  const attempts = new WeakSet<IDBTransaction>();
  migrations.forEach(({ version, newTables = [], tables }, index) => {
    db.version(version)
      .stores(Object.fromEntries(newTables.map((table) => [table, 'id'])))
      .upgrade(async (transaction) => {
        try {
          if (!attempts.has(transaction.idbtrans)) {
            attempts.add(transaction.idbtrans);
            const before = migrations[index - 1]?.version ?? INITIAL_SCHEMA_VERSION;
            await keepBeforeUpgrade(transaction, before, migrations.slice(index));
          }
          for (const [table, upgrade] of Object.entries(tables)) {
            await transaction
              .table(table)
              .toCollection()
              .modify((record: unknown, ref: { value: unknown }) => {
                ref.value = upgrade(record);
              });
          }
        } catch (error) {
          throw new UpgradeError(error instanceof Error ? error.message : String(error), {
            cause: error,
          });
        }
      });
  });
  // Dexie opens data of a newer version without a word. It may also raise the version by a tenth.
  const refuseNewerData = () => {
    const stored = Math.floor(db.backendDB().version / 10);
    if (stored > currentSchemaVersion(migrations)) throw new NewerDataError();
  };
  db.on('ready', refuseNewerData, true);
  db.on('versionchange', () => {
    db.close();
    onOutdated?.();
  });
  db.on('blocked', () => onBlocked?.());
  return db;
}

/**
 * Copies everything before the first change, in the same step as the upgrade. A migration that works
 * but does the wrong thing would otherwise be impossible to undo.
 */
async function keepBeforeUpgrade(
  transaction: Transaction,
  schemaVersion: number,
  pending: readonly Migration[],
): Promise<void> {
  const changesFiles = pending.some(({ tables }) => tables.attachments);
  const { objectStoreNames } = transaction.idbtrans;
  const read = async (table: TableName): Promise<StoredRecords[TableName][]> =>
    objectStoreNames.contains(table) ? transaction.table(table).toArray() : [];
  const collections: Record<string, unknown[]> = {};
  for (const table of COLLECTION_NAMES) collections[table] = await read(table);
  const snapshot = {
    collections,
    documents: await read('documents'),
    drawings: await read('drawings'),
    attachments: changesFiles ? await read('attachments') : [],
  } as unknown as WorkspaceSnapshot;
  if (!Object.values(collections).some(({ length }) => length > 0)) return;
  const workspace: { id: string } | undefined = await transaction.table('meta').get('workspace');
  const workspaceId = workspace?.id ?? null;
  await keepWorkspace(transaction, { workspaceId, reason: 'upgraded', schemaVersion }, snapshot);
}
