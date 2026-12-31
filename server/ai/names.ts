import type { TableName, WireRecords } from '@/contract';

/** What the API calls a field that has another name in the records. */
const IN_API: Readonly<Record<string, string>> = {
  typeId: 'kindId',
  hiddenRelationshipIds: 'hiddenConnectionIds',
  drawingIds: 'drawingId',
  isMindmap: 'type',
  scope: 'of',
};

export const nameInApi = (field: string): string => IN_API[field] ?? field;

/** The other way round. */
export const fieldOf = (name: string): string =>
  Object.keys(IN_API).find((field) => IN_API[field] === name) ?? name;

/** For some fields of some kinds of record, a reason. */
export type Fields = {
  readonly [K in TableName]?: { readonly [F in keyof WireRecords[K]]?: string };
};

const HAS_TEXT = 'A text is found with the id of what it belongs to';
const DATES_SET = 'Only decides which of two computers has set the dates last';
const WORDS = 'The words once more, for the search';
const STORED = 'How a text is stored';

/** The fields that an AI is not told about, with the reason. A test asks about all others. */
const NOT_TOLD: Fields = {
  concepts: { documentId: HAS_TEXT, datesSetAt: DATES_SET },
  questions: {
    answerDocumentId: HAS_TEXT,
    datesSetAt: DATES_SET,
    difficulty: 'The app does not show it any more, and only keeps it',
  },
  attempts: { documentId: HAS_TEXT },
  boards: { datesSetAt: DATES_SET },
  savedViews: {
    layout:
      'Told as display, columns, sorting and groupBy. How wide the columns are says nothing to an AI',
  },
  templates: { documentId: HAS_TEXT },
  documents: { plainText: WORDS, format: STORED, formatVersion: STORED },
  drawings: { plainText: WORDS },
};

export const isTold = (table: TableName, field: string): boolean =>
  !(field in (NOT_TOLD[table] ?? {}));
