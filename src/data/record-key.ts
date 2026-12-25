import type { TableName } from '@/contract';
import type { Id } from '@/domain';

export interface RecordKey {
  table: TableName;
  id: Id;
}

/** Records of different tables could have the same id. */
export const keyOf = ({ table, id }: RecordKey): string => `${table}:${id}`;
