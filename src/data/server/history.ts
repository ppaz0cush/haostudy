import {
  migrateRecord,
  type ContentVersions,
  type DrawingThen,
  type OwnerlessList,
  type PastRecord,
  type RecordHistory,
  type TableName,
  type TrashedRecord,
  type TrashPage,
} from '@/contract';
import type { TrashedEntity } from '@/domain';
import type { HistoryGateway, RecordStates } from '../gateway/history';
import { RequestError, type Connection } from './connection';
import { pathOf } from './reading';
import { fromWire } from './wire';

/** The history keeps records as they were written. They are upgraded whenever they are read. */
const upgrade = (table: TableName, { value, dataVersion }: PastRecord): object =>
  migrateRecord(table, fromWire(table, value), dataVersion);

/** The part of the gateway that is about the past. */
export function createHistoryGateway(
  connection: Connection,
  currentId: () => string,
): HistoryGateway {
  const read = <T>(path: string[], query: Record<string, string | number | undefined> = {}) => {
    const given = Object.entries(query).flatMap(([name, value]) =>
      value === undefined ? [] : [[name, String(value)]],
    );
    const search = given.length > 0 ? `?${new URLSearchParams(given)}` : '';
    return connection.get<T>(`${pathOf(currentId(), ...path)}${search}`);
  };

  return {
    readVersions: (table, id) => read<ContentVersions>(['records', table, id, 'versions']),
    readVersion: async (table, id, revision) =>
      upgrade(
        table,
        await read<PastRecord>(['records', table, id, 'versions', String(revision)]),
      ) as never,
    async readDrawingsThen(documentId, revision) {
      const path = ['records', 'documents', documentId, 'versions', String(revision), 'drawings'];
      return (await read<{ drawings: DrawingThen[] }>(path)).drawings;
    },
    async restorePage(conceptId, choice) {
      const path = `/documents/${encodeURIComponent(conceptId)}/restore`;
      try {
        return await connection.send('POST', path, choice);
      } catch (error) {
        if (!(error instanceof RequestError) || error.code !== 'changed_meanwhile') throw error;
        throw new Error(
          'Something was written or drawn on it since. How it was before is in its version history.',
          { cause: error },
        );
      }
    },
    async readHistory(collection, id, before) {
      const path = ['records', collection, id, 'history'];
      const { states, next } = await read<RecordHistory>(path, { before });
      return {
        next,
        states: states.map(({ value, dataVersion, ...state }) => ({
          ...state,
          value: upgrade(collection, { value, dataVersion }),
        })),
      } as RecordStates as never;
    },
    readTrash: (after) => read<TrashPage>(['trash'], { after }),
    async readTrashEntry(step) {
      try {
        const { records } = await read<{ records: TrashedRecord[] }>(['trash', step]);
        return records.map(
          ({ table, id, kind, ...past }) =>
            ({ collection: table, id, kind, value: upgrade(table, past) }) as TrashedEntity,
        );
      } catch (error) {
        if (error instanceof RequestError && error.code === 'not_found') return null;
        throw error;
      }
    },
    readOwnerless: () => read<OwnerlessList>(['ownerless']),
    async deleteForGood(request) {
      await connection.send('POST', pathOf(currentId(), 'trash', 'purge'), request);
    },
  };
}
