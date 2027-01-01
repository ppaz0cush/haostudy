import {
  TABLE_NAMES,
  type ContentTable,
  type Delta,
  type FoundPage,
  type Leads,
  type Mention,
  type MentionPage,
  type Position,
  type RecordChange,
  type RefusedRecord,
  type Settings,
  type StartOver,
  type StoredRecords,
  type TableName,
  type WireRecord,
  type WorkspaceCollections,
  type WorkspaceInfo,
} from '@/contract';
import { COLLECTION_NAMES, type Attachment, type Id, type Leading } from '@/domain';
import { whenIdle } from '@/shared/lib/when-idle';
import {
  UnsuitableBatchError,
  WorkspaceReplacedError,
  type Batch,
  type DataGateway,
  type LoadedRecords,
  type SaveResult,
  type SentChange,
  type StorageChange,
} from '../gateway/types';
import { createActivityGateway } from './activity';
import { RequestError, type Connection } from './connection';
import { isComplete, type CopyStore, type WorkspaceCopy } from './copy';
import { checksumOf, downloadFile, PARALLEL_FILES, uploadFile } from './files';
import { createHistoryGateway } from './history';
import { importSnapshot } from './import';
import { mapInParallel } from '@/shared/lib/parallel';
import {
  bringUpToDate,
  lookUp,
  pathOf,
  readChanges,
  readTable,
  readTogether,
  toDelta,
} from './reading';
import { fromWire, toWire } from './wire';

/** Others can replace everything, or change very much, while it is read. */
const ATTEMPTS = 3;

interface SettingsAnswer {
  settings: Settings;
}

/** Somebody is waiting for it at every letter, so it has to become clear soon that there is no connection. */
const SEARCH_TIMEOUT = 10_000;

const DAY = 24 * 60 * 60_000;

/** The data on the server of this app. `copies` keeps a copy of the metadata, so that the next start is faster. */
export function createServerGateway(
  connection: Connection,
  copies: CopyStore | null = null,
): DataGateway {
  let currentId = '';

  const readInfo = async (): Promise<WorkspaceInfo | null> => {
    try {
      return await connection.get<WorkspaceInfo>('/workspace');
    } catch (error) {
      // Only this answer means that there is no data. Anything else is a failure.
      if (error instanceof RequestError && error.code === 'not_found') return null;
      throw error;
    }
  };

  /** Tables of the current workspace, all from the same moment. */
  const readCurrent = async <K extends TableName>(names: readonly K[]) => {
    for (let attempt = 1; ; attempt++) {
      const info = await readInfo();
      if (!info) return null;
      try {
        const read = await readTogether(connection, info.id, info, names);
        if (read) return { ...info, ...read };
      } catch (error) {
        if (!(error instanceof WorkspaceReplacedError)) throw error;
      }
      if (attempt === ATTEMPTS) throw new Error('The data is changing too fast to be read');
    }
  };

  /** The current workspace as this browser knows it, with everything that has changed since. */
  const readFromCopy = async (copy: WorkspaceCopy) => {
    const [info, read] = await Promise.all([
      readInfo(),
      bringUpToDate(connection, copy.id, copy.position, copy.collections).catch((error) => {
        const isGone =
          error instanceof WorkspaceReplacedError ||
          (error instanceof RequestError && error.code === 'not_found');
        if (!isGone) throw error;
        return null;
      }),
    ]);
    return info?.id === copy.id && read ? { ...info, ...read } : null;
  };

  const readRecord = async <K extends keyof LoadedRecords>(table: K, id: Id) => {
    try {
      const path = pathOf(currentId, 'records', table, id);
      const { value } = await connection.get<{ value: WireRecord }>(path);
      return fromWire(table, value) as LoadedRecords[K];
    } catch (error) {
      if (error instanceof RequestError && error.code === 'not_found') return undefined;
      throw error;
    }
  };

  return {
    async loadWorkspace() {
      const found = await copies?.read().catch(() => null);
      const copy = found && isComplete(found) ? found : null;
      const known = copy && (await readFromCopy(copy));
      const read = known ?? (await readCurrent(COLLECTION_NAMES));
      if (!read) return null;
      const { id, createdAt, source, position, kept, tables: collections } = read;
      currentId = id;
      const loadedAt = (known && copy?.loadedAt) ?? Date.now();
      const isOld = Math.abs(Date.now() - loadedAt) > DAY;
      if (copies && (isOld || position.head !== copy?.position.head)) {
        const copyAgain = async () => {
          // Once a day from scratch, so that a mistake in the copy could not last.
          const fresh = isOld ? await readCurrent(COLLECTION_NAMES) : read;
          if (!fresh) return;
          await copies.write({
            id: fresh.id,
            position: fresh.position,
            collections: fresh.tables,
            loadedAt: isOld ? Date.now() : loadedAt,
          });
        };
        whenIdle(() => void copyAgain().catch(console.warn));
      }
      return { id, createdAt, source, position, kept, collections };
    },

    save: (batch) => saveBatch(connection, batch),
    fetchChanges: (workspaceId, since) => readChanges(connection, workspaceId, since),
    findRecords: (workspaceId, records) => lookUp(connection, workspaceId, records),

    getContent: <K extends ContentTable>(table: K, id: Id) =>
      readRecord(table, id) as Promise<StoredRecords[K] | undefined>,
    getFileInfo: (id) => readRecord('attachments', id),
    getAll: <K extends keyof LoadedRecords>(table: K) =>
      readTable(connection, currentId, table) as Promise<LoadedRecords[K][]>,
    getFile: (id) => downloadFile(connection, currentId, id),

    async exportAll(keptId) {
      const read = keptId
        ? { id: keptId, tables: await readKept(connection, keptId) }
        : await readCurrent(TABLE_NAMES);
      if (!read) throw new Error('There is no data yet');
      const { documents, drawings, attachments: files, ...collections } = read.tables;
      const missingFiles: string[] = [];
      const attachments = await mapInParallel(files, PARALLEL_FILES, async (file) => {
        const blob = await downloadFile(connection, read.id, file.id);
        if (!blob) missingFiles.push(file.name);
        return { ...file, blob };
      });
      return {
        collections,
        documents,
        drawings,
        attachments: attachments.filter((file): file is Attachment => file.blob !== undefined),
        missingFiles,
      };
    },

    replaceAll: (snapshot, options) => importSnapshot(connection, snapshot, options),
    async bringBack(keptId) {
      try {
        await connection.send('POST', pathOf(keptId, 'activate'), { counts: {} });
      } catch (error) {
        // It is no failure when only the answer got lost.
        const current = await readInfo().catch(() => null);
        if (current?.id !== keptId) throw error;
      }
    },
    async deleteKept(keptId) {
      await connection.send('DELETE', pathOf(keptId));
    },
    history: createHistoryGateway(connection, () => currentId),
    activity: createActivityGateway(connection),

    async findMentions(id) {
      const mentions: Mention[] = [];
      for (let offset: number | null = 0; offset !== null;) {
        const query = new URLSearchParams({ of: id, limit: '200', offset: String(offset) });
        try {
          const page: MentionPage = await connection.get<MentionPage>(`/mentions?${query}`);
          mentions.push(...page.items);
          offset = page.next;
        } catch (error) {
          // It was created a moment ago and could not be saved, or somebody else has deleted it.
          if (error instanceof RequestError && error.code === 'not_found') return [];
          throw error;
        }
      }
      return mentions;
    },

    async findLeading(conceptIds) {
      const path = pathOf(currentId, 'links');
      return (await connection.send<{ links: Leading[] }>('POST', path, { conceptIds })).links;
    },

    readLeads(since) {
      const query = since
        ? `?${new URLSearchParams({ revision: String(since.revision), head: since.head })}`
        : '';
      return connection.get<Leads>(`${pathOf(currentId, 'uses')}${query}`);
    },

    async findParts(places) {
      const path = pathOf(currentId, 'uses', 'parts');
      return (await connection.send<{ parts: (Id | null)[] }>('POST', path, { places })).parts;
    },

    async findWritten(documentIds) {
      const path = pathOf(currentId, 'uses', 'texts');
      return (await connection.send<{ written: Id[] }>('POST', path, { documentIds })).written;
    },

    searchTexts(query, limit, { types, boardIds, topicIds, subpageIds }) {
      const lists = Object.entries({ types, boardIds, topicIds, subpageIds })
        .filter(([, values]) => values.length > 0)
        .map(([name, values]) => [name, values.join(',')]);
      const parameters = {
        query,
        limit: String(limit),
        archived: 'no',
        titles: 'no',
        partial: 'no',
        ...(Object.fromEntries(lists) as Record<string, string>),
      };
      return connection.get<FoundPage>(
        `/search?${new URLSearchParams(parameters)}`,
        SEARCH_TIMEOUT,
      );
    },

    loadSettings: async () => (await connection.get<SettingsAnswer>('/settings')).settings,
    saveSettings: async (settings) =>
      (await connection.send<SettingsAnswer>('POST', '/settings', { settings })).settings,
  };
}

/** Nobody works with earlier data, so its tables do not have to be read at the same moment. */
async function readKept(connection: Connection, id: string) {
  const lists = await Promise.all(
    TABLE_NAMES.map(async (table) => [table, await readTable(connection, id, table)]),
  );
  return Object.fromEntries(lists) as WorkspaceCollections & {
    [K in keyof LoadedRecords]: LoadedRecords[K][];
  };
}

/** Sends the files first, because a record can only refer to a file that is there. */
async function saveBatch(
  connection: Connection,
  { id: batch, workspaceId, since, changes, lost, isLate = false }: Batch,
): Promise<SaveResult> {
  const checksums = new Map<Id, string>();
  const refused: Pick<RefusedRecord, 'table' | 'id' | 'reason'>[] = [];
  const files = changes.filter(
    (change): change is StorageChange & { table: 'attachments'; value: Attachment } =>
      change.table === 'attachments' && change.value !== null,
  );
  await mapInParallel(files, PARALLEL_FILES, async ({ table, id, value: file }) => {
    const refuse = (reason: string) => void refused.push({ table, id, reason });
    const checksum = await checksumOf(file.blob).catch(() => null);
    if (!checksum) return refuse(`The file "${file.name}" cannot be read any more`);
    checksums.set(id, checksum);
    try {
      await uploadFile(connection, file);
    } catch (error) {
      if (!(error instanceof UnsuitableBatchError)) throw error;
      refuse(`"${file.name}": ${error.message}`);
    }
  });
  if (refused.length > 0) return { type: 'refused', refused };

  const toChange = (change: SentChange): RecordChange => {
    const { table, id, value, step, keepsVersion, last } = change;
    return {
      table,
      id,
      value: value && toWire(table, value, checksums.get(id)),
      step,
      keepsVersion,
      last: value || !last ? undefined : toWire(table, last as StoredRecords[TableName]),
    };
  };
  try {
    const position = await connection.send<Position>('POST', pathOf(workspaceId, 'changes'), {
      since,
      batch,
      changes: changes.map(toChange),
      lost: lost.map(toChange),
      late: isLate,
    });
    return { type: 'saved', position };
  } catch (error) {
    if (!(error instanceof RequestError)) throw error;
    if (error.code === 'behind') {
      return { type: 'behind', delta: toDelta(error.details as Delta | StartOver) };
    }
    if (error.code !== 'refused') throw error;
    return { type: 'refused', refused: (error.details as { refused: RefusedRecord[] }).refused };
  }
}
