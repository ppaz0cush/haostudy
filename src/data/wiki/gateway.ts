import type { TableName, WorkspaceCollections } from '@/contract';
import { COLLECTION_NAMES, isSame, type Attachment, type Drawing, type Id } from '@/domain';
import type {
  DataGateway,
  FileInfo,
  FoundChange,
  LoadedRecords,
  RemoteChange,
} from '../gateway/types';
import { inStore, request, type StoredRecord } from './browser-store';
import { exampleRecords, exampleTemplate } from './example';
import { noteWritten, startWiki } from './store';

const WORKSPACE = 'wiki-trial';

type LogEntry = { table: TableName; id: Id; batch: string }[];

const notInTrial = (): never => {
  throw new Error('This is not part of the trial of the Wiki');
};

const readAll = async (): Promise<StoredRecord[]> =>
  inStore('readonly', (store) => request(store('records').getAll() as IDBRequest<StoredRecord[]>));

const read = async <K extends TableName>(table: K, id: Id): Promise<StoredRecord<K> | undefined> =>
  inStore('readonly', (store) =>
    request(store('records').get([table, id]) as IDBRequest<StoredRecord<K> | undefined>),
  );

const isCollection = (table: string): boolean =>
  (COLLECTION_NAMES as readonly string[]).includes(table);

const lastRevision = async (log: IDBObjectStore): Promise<number> => {
  const cursor = await request(log.openKeyCursor(null, 'prev'));
  return cursor ? Number(cursor.key) : 0;
};

const positionAt = (revision: number) => ({ revision, head: String(revision) });

const withoutBlob = (attachment: Attachment): FileInfo => {
  const info: Partial<Attachment> = { ...attachment };
  delete info.blob;
  return info as FileInfo;
};

/** Whether somebody has written or drawn, and not only a new picture of the same drawing was made. */
function isWritten(table: TableName, value: object | null, before: object | undefined): boolean {
  if (!value) return false;
  if (table === 'documents') return true;
  if (table !== 'drawings') return false;
  return before ? !isSame((value as Drawing).content, (before as Drawing).content) : false;
}

/** Those who tried the Wiki before it had templates get the example as well, but only once: it can be deleted. */
async function addTemplateOnce(): Promise<void> {
  const mark = { table: 'seeded', id: 'template' };
  await inStore('readwrite', async (store) => {
    if (await request(store('wiki').get([mark.table, mark.id]))) return;
    store('wiki').put({ ...mark, value: {} });
    const { records, wiki } = exampleTemplate();
    if (await request(store('wiki').get(['articles', wiki[0]!.id]))) return;
    for (const record of records) store('records').put({ ...record, batch: null });
    for (const record of wiki) store('wiki').put(record);
  });
}

/**
 * Keeps the trial of the Wiki in this browser, behind the same interface as the server. Everything above it, such as the editor,
 * the canvas, tags and templates, is the real one.
 */
export const browserGateway: DataGateway = {
  async loadWorkspace() {
    const isNew = await inStore('readonly', async (store) => {
      const count = await request(store('records').count());
      return count === 0;
    });
    if (isNew) {
      const { records, wiki } = exampleRecords();
      await inStore('readwrite', async (store) => {
        // Another tab may have been faster.
        if ((await request(store('records').count())) > 0) return;
        for (const record of records) store('records').put({ ...record, batch: null });
        for (const record of wiki) store('wiki').put(record);
      });
    }
    await addTemplateOnce();
    await startWiki();
    const records = await readAll();
    const collections = Object.fromEntries(
      COLLECTION_NAMES.map((name) => [
        name,
        records.filter(({ table }) => table === name).map(({ value }) => value),
      ]),
    ) as unknown as WorkspaceCollections;
    const revision = await inStore('readonly', (store) => lastRevision(store('log')));
    return {
      id: WORKSPACE,
      createdAt: new Date(0).toISOString(),
      source: null,
      position: positionAt(revision),
      kept: [],
      collections,
    };
  },

  async save({ id: batch, since, changes }) {
    const delta = await browserGateway.fetchChanges(WORKSPACE, since);
    if (delta && delta.changes.length > 0) return { type: 'behind', delta };
    const written: { table: TableName; id: Id }[] = [];
    const revision = await inStore('readwrite', async (store) => {
      for (const { table, id, value } of changes) {
        const before = await request(
          store('records').get([table, id]) as IDBRequest<StoredRecord | undefined>,
        );
        if (isWritten(table, value, before?.value)) written.push({ table, id });
        if (value) store('records').put({ table, id, value, batch });
        else store('records').delete([table, id]);
      }
      const entry: LogEntry = changes.map(({ table, id }) => ({ table, id, batch }));
      return Number(await request(store('log').add(entry)));
    });
    for (const { table, id } of written) noteWritten(table as 'documents' | 'drawings', id);
    return { type: 'saved', position: positionAt(revision) };
  },

  async fetchChanges(_, since) {
    return inStore('readonly', async (store) => {
      const position = positionAt(await lastRevision(store('log')));
      const range = IDBKeyRange.lowerBound(since.revision, true);
      const entries = await request(store('log').getAll(range) as IDBRequest<LogEntry[]>);
      const latest = new Map(entries.flat().map((entry) => [`${entry.table}/${entry.id}`, entry]));
      const changes: RemoteChange[] = [];
      for (const { table, id, batch } of latest.values()) {
        if (!isCollection(table)) {
          changes.push({ table, id, batch });
          continue;
        }
        const found = await request(
          store('records').get([table, id]) as IDBRequest<StoredRecord | undefined>,
        );
        changes.push({ table, id, batch, value: found?.value ?? null });
      }
      return { position, changes };
    });
  },

  async findRecords(_, records) {
    return Promise.all(
      records.map(async ({ table, id }) => {
        const found = await read(table, id);
        return {
          table,
          id,
          value: found?.value ?? null,
          batch: found?.batch ?? null,
        } as FoundChange;
      }),
    );
  },

  getContent: async (table, id) => (await read(table, id))?.value,
  async getFileInfo(id) {
    const file = await read('attachments', id);
    return file && withoutBlob(file.value);
  },
  async getAll(table) {
    const found = (await readAll()).filter((record) => record.table === table);
    return found.map(({ value }) =>
      table === 'attachments' ? withoutBlob(value as Attachment) : value,
    ) as LoadedRecords[typeof table][];
  },
  getFile: async (id) => (await read('attachments', id))?.value?.blob,

  exportAll: async () => notInTrial(),
  replaceAll: async () => notInTrial(),
  bringBack: async () => notInTrial(),
  deleteKept: async () => notInTrial(),

  history: {
    readVersions: async () => notInTrial(),
    readVersion: async () => notInTrial(),
    readHistory: async () => ({ states: [], next: null }),
    readTrash: async () => notInTrial(),
    readTrashEntry: async () => null,
    readOwnerless: async () => notInTrial(),
    deleteForGood: async () => notInTrial(),
  },
  activity: {
    readJobs: async () => notInTrial(),
    readJob: async () => null,
    takeBack: async () => null,
  },
  findMentions: async () => [],
  searchTexts: async () => notInTrial(),

  // The other workspaces exchange them with the server. What is changed here waits in this browser until one of them is open.
  loadSettings: async () => ({}),
  saveSettings: async (settings) => settings,
};
