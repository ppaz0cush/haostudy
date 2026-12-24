import { Dexie, type EntityTable } from 'dexie';
import { COLLECTION_NAMES, type CollectionName } from '@/domain';
import { INITIAL_SCHEMA_VERSION, MIGRATIONS, type Migration } from '../migrations';
import type { DataGateway, StoredRecords, TableName, WorkspaceCollections } from './types';

const TABLES: readonly TableName[] = [...COLLECTION_NAMES, 'documents', 'attachments'];

type Row = StoredRecords[TableName];

function openDatabase(name: string, migrations: readonly Migration[]): Dexie {
  const db = new Dexie(name);
  // Metadata is filtered in memory, so records only need their primary key.
  db.version(INITIAL_SCHEMA_VERSION).stores({
    ...Object.fromEntries(TABLES.map((table) => [table, 'id'])),
    meta: 'key',
  });
  for (const { version, tables } of migrations) {
    db.version(version).upgrade(async (transaction) => {
      for (const [table, upgrade] of Object.entries(tables)) {
        await transaction
          .table(table)
          .toCollection()
          .modify((record: unknown, ref: { value: unknown }) => {
            ref.value = upgrade(record);
          });
      }
    });
  }
  return db;
}

interface IndexedDbOptions {
  name?: string;
  migrations?: readonly Migration[];
  /** Called when a newer version of the app needs this tab to let go of the database. */
  onOutdated?: () => void;
}

export function createIndexedDbGateway({
  name = 'haostudy',
  migrations = MIGRATIONS,
  onOutdated,
}: IndexedDbOptions = {}): DataGateway {
  const db = openDatabase(name, migrations);
  db.on('versionchange', () => {
    db.close();
    onOutdated?.();
  });
  const table = (tableName: TableName) => db.table(tableName) as EntityTable<Row, 'id'>;
  const allTables = [...TABLES.map((tableName) => db.table(tableName)), db.table('meta')];

  const loadCollections = async (): Promise<WorkspaceCollections> => {
    const lists = await Promise.all(
      COLLECTION_NAMES.map((collection) => table(collection).toArray()),
    );
    return Object.fromEntries(
      COLLECTION_NAMES.map((collection, index) => [collection, lists[index]]),
    ) as unknown as WorkspaceCollections;
  };

  return {
    loadWorkspace: () =>
      db.transaction('r', allTables, async () =>
        (await db.table('meta').get('initialized')) ? loadCollections() : null,
      ),

    applyChanges: async (changes) => {
      const byTable = new Map<TableName, { put: Row[]; remove: string[] }>();
      for (const { table: tableName, id, value } of changes) {
        const group = byTable.get(tableName) ?? { put: [], remove: [] };
        if (value) group.put.push(value);
        else group.remove.push(id);
        byTable.set(tableName, group);
      }
      await db.transaction('rw', [...byTable.keys()], async () => {
        for (const [tableName, { put, remove }] of byTable) {
          if (put.length > 0) await table(tableName).bulkPut(put);
          if (remove.length > 0) await table(tableName).bulkDelete(remove);
        }
      });
    },

    getDocument: (id) => db.table<StoredRecords['documents']>('documents').get(id),
    getAttachment: (id) => db.table<StoredRecords['attachments']>('attachments').get(id),

    exportAll: () =>
      db.transaction('r', allTables, async () => ({
        collections: await loadCollections(),
        documents: await db.table<StoredRecords['documents']>('documents').toArray(),
        attachments: await db.table<StoredRecords['attachments']>('attachments').toArray(),
      })),

    replaceAll: ({ collections, documents, attachments }) =>
      db.transaction('rw', allTables, async () => {
        await Promise.all(allTables.map((entry) => entry.clear()));
        for (const collection of COLLECTION_NAMES as readonly CollectionName[]) {
          await table(collection).bulkPut(collections[collection]);
        }
        await table('documents').bulkPut(documents);
        await table('attachments').bulkPut(attachments);
        await db.table('meta').put({ key: 'initialized', at: new Date().toISOString() });
      }),
  };
}
