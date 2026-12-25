import {
  TABLE_NAMES,
  type ContentTable,
  type Delta,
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
import { COLLECTION_NAMES, type Attachment, type Id } from '@/domain';
import {
  UnsuitableBatchError,
  WorkspaceReplacedError,
  type Batch,
  type DataGateway,
  type LoadedRecords,
  type SaveResult,
  type StorageChange,
} from '../gateway/types';
import { RequestError, type Connection } from './connection';
import { checksumOf, downloadFile, PARALLEL_FILES, uploadFile } from './files';
import { importSnapshot } from './import';
import { mapInParallel } from './parallel';
import { lookUp, pathOf, readChanges, readTable, readTogether, toDelta } from './reading';
import { fromWire, toWire } from './wire';

/** Others can replace everything, or change very much, while it is read. */
const ATTEMPTS = 3;

interface SettingsAnswer {
  settings: Settings;
}

/** The data on the server of this app. */
export function createServerGateway(connection: Connection): DataGateway {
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
      const read = await readCurrent(COLLECTION_NAMES);
      if (!read) return null;
      const { id, createdAt, source, position, kept, tables: collections } = read;
      currentId = id;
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
      await connection.send('POST', pathOf(keptId, 'activate'), { counts: {} });
    },
    async deleteKept(keptId) {
      await connection.send('DELETE', pathOf(keptId));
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

  const toChange = ({ table, id, value }: StorageChange): RecordChange => ({
    table,
    id,
    value: value && toWire(table, value, checksums.get(id)),
  });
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
