import { COLLECTION_NAMES, type IsoDateTime } from '@/domain';
import { resolveChange } from '../merge';
import { currentSchemaVersion, MIGRATIONS } from '../migrations';
import { openDatabase, TABLES, type DatabaseOptions } from './database';
import {
  addLateChanges,
  deleteKept,
  keepWorkspace,
  listKept,
  listKeptFileIds,
  readKeptWorkspace,
  removeKept,
} from './kept-workspaces';
import {
  WorkspaceReplacedError,
  type DataGateway,
  type StorageChange,
  type StoredRecords,
  type TableName,
  type UnsavedChange,
  type WorkspaceCollections,
  type WorkspaceSnapshot,
} from './types';

type Row = StoredRecords[TableName];

/** Single records about the workspace as a whole, by key. */
interface Meta {
  workspace: { id: string; replacedAt?: IsoDateTime | null };
  revision: { value: number };
  /** Written by the first version, whose workspaces had no id. */
  initialized: object;
  /** The only workspace that earlier versions kept. */
  previous: { id: string; schemaVersion: number; snapshot: WorkspaceSnapshot };
}

export function createIndexedDbGateway(options: DatabaseOptions = {}): DataGateway {
  const { migrations = MIGRATIONS } = options;
  const schemaVersion = currentSchemaVersion(migrations);
  const db = openDatabase({ ...options, migrations });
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
  const writeSnapshot = async (id: string, snapshot: WorkspaceSnapshot) => {
    const rows = { ...snapshot.collections, ...snapshot } as unknown as Record<TableName, Row[]>;
    for (const tableName of TABLES) {
      await table(tableName).clear();
      await table(tableName).bulkPut(rows[tableName]);
    }
    await writeMeta('workspace', { id });
  };
  const keepCurrent = async (workspaceId: string) =>
    keepWorkspace(db, { workspaceId, reason: 'replaced', schemaVersion }, await readSnapshot());

  /** Whenever there is one, because an older version of the app may be used in between. */
  const adoptPreviousWorkspace = async () => {
    if ((await db.table('meta').where('key').equals('previous').count()) === 0) return;
    await db.transaction('rw', ['meta'], async () => {
      const previous = await readMeta('previous');
      if (!previous) return;
      const { id: workspaceId, snapshot, schemaVersion: version } = previous;
      const at = (await readMeta('workspace'))?.replacedAt ?? undefined;
      await keepWorkspace(
        db,
        { workspaceId, reason: 'replaced', schemaVersion: version, ...(at ? { at } : {}) },
        snapshot,
      );
      await db.table('meta').delete('previous');
    });
  };

  return {
    loadWorkspace: async () => {
      // Opening it here reports the real reason when it fails; other calls would hide it.
      await db.open();
      // Not worth refusing to start. The next start tries again.
      await adoptPreviousWorkspace().catch(console.warn);
      return db.transaction('r', everything, async () => {
        const workspace = await readMeta('workspace');
        if (!workspace) return null;
        openedId = workspace.id;
        return {
          id: workspace.id,
          revision: (await readMeta('revision'))?.value ?? 0,
          kept: await listKept(db),
          collections: await readCollections(),
        };
      });
    },

    initialize: (snapshot) =>
      db.transaction('rw', everything, async () => {
        if (await readMeta('workspace')) return;
        const id = crypto.randomUUID();
        if (await readMeta('initialized')) await writeMeta('workspace', { id });
        else await writeSnapshot(id, snapshot);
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
        if (workspace) await keepCurrent(workspace.id);
        const id = crypto.randomUUID();
        await writeSnapshot(id, snapshot);
        return id;
      }),

    bringBack: (keptId) =>
      db.transaction('rw', everything, async () => {
        const workspace = await readMeta('workspace');
        if (!workspace) throw new Error('There is no data to exchange it with');
        const { info, snapshot, isComplete } = await readKeptWorkspace(
          db,
          keptId,
          migrations,
          true,
        );
        await keepCurrent(workspace.id);
        // An original of an older version stays, because upgrading it may turn out to be wrong. So
        // does one with changes that could not be applied.
        const isExchanged =
          info.reason === 'replaced' && info.schemaVersion === schemaVersion && isComplete;
        if (isExchanged) await removeKept(db, keptId);
        // Open tabs and late changes recognize their data by the id. A state from before an update
        // must therefore not take it, and neither must one of two that were replaced.
        const isOriginal =
          info.reason === 'replaced' &&
          !(await listKept(db)).some(
            (other) => other.reason === 'replaced' && other.workspaceId === info.workspaceId,
          );
        const id = isOriginal && info.workspaceId ? info.workspaceId : crypto.randomUUID();
        await writeSnapshot(id, snapshot);
        return id;
      }),

    amendKept: (workspaceId, changes) =>
      db.transaction('rw', ['meta'], () => addLateChanges(db, workspaceId, changes, schemaVersion)),

    readKept: async (keptId) => {
      const { snapshot, schemaVersion: version } = await db.transaction(
        'r',
        ['meta', 'attachments'],
        () => readKeptWorkspace(db, keptId, migrations, false),
      );
      return { snapshot, schemaVersion: version };
    },

    deleteKept: (keptId) =>
      db.transaction('rw', ['meta', 'attachments'], () => deleteKept(db, keptId, migrations)),
    getKeptFileIds: () => db.transaction('r', ['meta'], () => listKeptFileIds(db)),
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
