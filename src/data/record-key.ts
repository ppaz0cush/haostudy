import type { TableName } from '@/contract';
import type { Id } from '@/domain';

export interface RecordKey {
  table: TableName;
  id: Id;
}

/** Records of different tables could have the same id. */
export const keyOf = ({ table, id }: RecordKey): string => `${table}:${id}`;

/** The history has one line for each record of a batch, so another edit of the same record has to follow in the next one. */
export const firstOfEach = <T extends RecordKey>(edits: readonly T[]): T[] => [
  ...new Map(edits.toReversed().map((edit) => [keyOf(edit), edit])).values(),
];
