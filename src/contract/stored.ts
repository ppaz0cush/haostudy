import type { Attachment, CollectionName, Collections, Drawing, RichDocument } from '@/domain';

/** Everything that is stored: metadata collections plus content that is loaded on demand. */
export interface StoredRecords extends Collections {
  documents: RichDocument;
  drawings: Drawing;
  attachments: Attachment;
}

export type TableName = keyof StoredRecords;

/** Records that are only loaded when they are shown. Everything else is in memory. */
export const CONTENT_TABLES = ['documents', 'drawings'] as const satisfies readonly TableName[];
export type ContentTable = (typeof CONTENT_TABLES)[number];

export const isContentTable = (table: TableName): table is ContentTable =>
  (CONTENT_TABLES as readonly TableName[]).includes(table);

/** A record comes after everything it refers to. Deleting goes the other way. */
export const PARENTS_FIRST = [
  'attachments',
  'drawings',
  'documents',
  'topics',
  'subpages',
  'relationshipTypes',
  'fields',
  'choices',
  'concepts',
  'practiceResults',
  'relationships',
  'boards',
  'boardFrames',
  'boardNodes',
  'questions',
  'questionReviews',
  'attempts',
  'savedViews',
  'templates',
  'folders',
  'tableViews',
] as const satisfies readonly TableName[];

export type WorkspaceCollections = { [K in CollectionName]: Collections[K][] };

/** Everything a workspace contains, with its files. */
export interface WorkspaceSnapshot {
  collections: WorkspaceCollections;
  documents: RichDocument[];
  drawings: Drawing[];
  attachments: Attachment[];
}
