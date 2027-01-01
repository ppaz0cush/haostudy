import type { TableName, WireRecords } from '@/contract';

/** For some fields of some kinds of record, a reason. */
export type Fields = {
  readonly [K in TableName]?: { readonly [F in keyof WireRecords[K]]?: string };
};

const HAS_TEXT = 'A text is found with the id of what it belongs to';
const DATES_SET = 'Only decides which of two computers has set the dates last';
const WORDS = 'The words once more, for the search';
const STORED = 'How a text is stored';
const WHEN_STORED = '`practicedAt` says when he practiced, and nothing else of it has a date';

/** The fields that an AI is not told about, with the reason. A test asks about all others. */
const NOT_TOLD: Fields = {
  concepts: { documentId: HAS_TEXT, datesSetAt: DATES_SET },
  documents: { plainText: WORDS, format: STORED, formatVersion: STORED },
  drawings: { plainText: WORDS },
  practiceResults: { createdAt: WHEN_STORED, updatedAt: WHEN_STORED },
};

export const isTold = (table: TableName, field: string): boolean =>
  !(field in (NOT_TOLD[table] ?? {}));
