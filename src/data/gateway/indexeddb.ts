import { Dexie } from 'dexie';
import { COLLECTION_NAMES, nowIso, type IsoDateTime } from '@/domain';
import { resolveChange } from '../merge';
import {
  currentSchemaVersion,
  INITIAL_SCHEMA_VERSION,
  INITIAL_TABLES,
  migrateSnapshot,
  MIGRATIONS,
  type Migration,
} from '../migrations';
import {
  CONTENT_TABLES,
  WorkspaceReplacedError,
  type DataGateway,
  type StorageChange,
  type StoredRecords,
  type TableName,
  type UnsavedChange,
  type WorkspaceCollections,
  type WorkspaceSnapshot,
} from './types';

const TABLES: readonly TableName[] = [...COLLECTION_NAMES, ...CONTENT_TABLES, 'attachments'];

type Row = StoredRecords[TableName];

/** Single records about the workspace as a whole, by key. */
interface Meta {
  workspace: { id: string; replacedAt: IsoDateTime | null };
  revision: { value: number };
  previous: { id: string; schemaVersion: number; snapshot: WorkspaceSnapshot };
  /** Written by the first version, whose workspaces had no id. */
  initialized: object;
}

function openDatabase(name: string, migrations: readonly Migration[]): Dexie {
  const db = new Dexie(name);
  // Metadata is filtered in memory, so records only need their primary key.
  db.version(INITIAL_SCHEMA_VERSION).stores({
    ...Object.fromEntries(INITIAL_TABLES.map((table) => [table, 'id'])),
    meta: 'key',
  });
  for (const { version, newTables = [], tables } of migrations) {
    const schema = Object.fromEntries(newTables.map((table) => [table, 'id']));
    db.version(version)
      .stores(schema)
      .upgrade(async (transaction) => {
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
  /**
   * The workspace this tab has loaded; writes to any other one are refused. Replacing it does not
   * change this, because what this tab has in memory still belongs to the old one.
   */
  let openedId: string | null = null;

  const table = (tableName: TableName) => db.table<Row, string>(tableName);
  const everything = [...TABLES, 'meta'];
  const readMeta = async <K extends keyof Meta>(key: K): Promise<Meta[K] | undefined> =>
    db.table('meta').get(key);
  const writeMeta = <K extends keyof Meta>(key: K, value: Meta[K]) =>
    db.table('meta').put({ key, ...value });

  // The following helpers must be called inside of a transaction.
  const readCollections = async (): Promise<WorkspaceCollections> => {
    const lists = await Promise.all(
      COLLECTION_NAMES.map((collection) => table(collection).toArray()),
    );
    return Object.fromEntries(
      COLLECTION_NAMES.map((collection, index) => [collection, lists[index]]),
    ) as unknown as WorkspaceCollections;
  };
  const readSnapshot = async () =>
    ({
      collections: await readCollections(),
      documents: await table('documents').toArray(),
      drawings: await table('drawings').toArray(),
      attachments: await table('attachments').toArray(),
    }) as WorkspaceSnapshot;
  const writeSnapshot = async (
    id: string,
    snapshot: WorkspaceSnapshot,
    replacedAt: IsoDateTime | null,
  ) => {
    const rows = { ...snapshot.collections, ...snapshot } as unknown as Record<TableName, Row[]>;
    for (const tableName of TABLES) {
      await table(tableName).clear();
      await table(tableName).bulkPut(rows[tableName]);
    }
    await writeMeta('workspace', { id, replacedAt });
  };
  const keepAsPrevious = async (id: string) =>
    writeMeta('previous', {
      id,
      schemaVersion: currentSchemaVersion(migrations),
      snapshot: await readSnapshot(),
    });

  return {
    loadWorkspace: () =>
      db.transaction('r', everything, async () => {
        const workspace = await readMeta('workspace');
        if (!workspace) return null;
        openedId = workspace.id;
        return {
          ...workspace,
          revision: (await readMeta('revision'))?.value ?? 0,
          collections: await readCollections(),
        };
      }),

    initialize: (snapshot) =>
      db.transaction('rw', everything, async () => {
        if (await readMeta('workspace')) return;
        const id = crypto.randomUUID();
        if (await readMeta('initialized')) await writeMeta('workspace', { id, replacedAt: null });
        else await writeSnapshot(id, snapshot, null);
      }),

    applyChanges: (changes) =>
      db.transaction(
        'rw',
        [...new Set(changes.map((change) => change.table)), 'meta'],
        async () => {
          const workspace = await readMeta('workspace');
          if (openedId && workspace?.id !== openedId) throw new WorkspaceReplacedError();
          const saved: StorageChange[] = [];
          for (const [tableName, group] of groupByTable(changes)) {
            const stored = await table(tableName).bulkGet(group.map(({ id }) => id));
            const put: Row[] = [];
            const remove: string[] = [];
            group.forEach((change, index) => {
              const value = resolveChange(change, stored[index]);
              saved.push({ table: tableName, id: change.id, value } as StorageChange);
              if (value && value !== stored[index]) put.push(value);
              else if (!value && stored[index]) remove.push(change.id);
            });
            await table(tableName).bulkPut(put);
            await table(tableName).bulkDelete(remove);
          }
          const revision = ((await readMeta('revision'))?.value ?? 0) + 1;
          await writeMeta('revision', { value: revision });
          return { revision, changes: saved };
        },
      ),

    getContent: (tableName, id) => db.table(tableName).get(id),
    getAttachment: (id) => db.table<StoredRecords['attachments']>('attachments').get(id),
    getAll: (tableName) => db.table(tableName).toArray(),

    exportAll: () => db.transaction('r', everything, readSnapshot),

    replaceAll: (snapshot) =>
      db.transaction('rw', everything, async () => {
        const workspace = await readMeta('workspace');
        if (workspace) await keepAsPrevious(workspace.id);
        const id = crypto.randomUUID();
        await writeSnapshot(id, snapshot, workspace ? nowIso() : null);
        return id;
      }),

    restorePrevious: () =>
      db.transaction('rw', everything, async () => {
        const workspace = await readMeta('workspace');
        const previous = await readMeta('previous');
        if (!workspace || !previous) throw new Error('There is no previous data');
        await keepAsPrevious(workspace.id);
        await writeSnapshot(
          previous.id,
          migrateSnapshot(previous.snapshot, previous.schemaVersion, migrations),
          nowIso(),
        );
        return previous.id;
      }),

    amendPrevious: (workspaceId, changes) =>
      db.transaction('rw', ['meta'], async () => {
        const previous = await readMeta('previous');
        if (previous?.id !== workspaceId) return false;
        const { collections, ...content } = migrateSnapshot(
          previous.snapshot,
          previous.schemaVersion,
          migrations,
        );
        const rows = { ...collections, ...content } as unknown as Record<TableName, Row[]>;
        for (const [tableName, group] of groupByTable(changes)) {
          const records = new Map(rows[tableName].map((row) => [row.id, row]));
          for (const change of group) {
            const value = resolveChange(change, records.get(change.id));
            if (value) records.set(change.id, value);
            else records.delete(change.id);
          }
          rows[tableName] = [...records.values()];
        }
        const { documents, drawings, attachments, ...others } = rows;
        const snapshot = { collections: others, documents, drawings, attachments };
        await writeMeta('previous', {
          ...previous,
          schemaVersion: currentSchemaVersion(migrations),
          snapshot: snapshot as unknown as WorkspaceSnapshot,
        });
        return true;
      }),
  };
}

function groupByTable(changes: readonly UnsavedChange[]): Map<TableName, UnsavedChange[]> {
  const groups = new Map<TableName, UnsavedChange[]>();
  for (const change of changes) {
    const group = groups.get(change.table);
    if (group) group.push(change);
    else groups.set(change.table, [change]);
  }
  return groups;
}
