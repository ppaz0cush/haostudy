import type { TableName, WireRecords } from '@/contract';

/** How one field of a record is stored. */
export type Field = { kind: 'value' | 'boolean' | 'json'; column: string } | ListField;

/** A list of ids: one row each, in a table of its own. */
export interface ListField {
  kind: 'ids';
  table: string;
  owner: string;
  item: string;
}

export interface RecordDefinition {
  table: string;
  /** In the order in which the fields appear in the record. */
  fields: Readonly<Record<string, Field>>;
}

const value = (column: string): Field => ({ kind: 'value', column });
const boolean = (column: string): Field => ({ kind: 'boolean', column });
const json = (column: string): Field => ({ kind: 'json', column });
const ids = (table: string, owner: string, item: string): ListField => ({
  kind: 'ids',
  table,
  owner,
  item,
});

const id = value('id');
const timestamps = { createdAt: value('created_at'), updatedAt: value('updated_at') };

/** The compiler reports a field that is missing here or does not exist any more. */
function define<K extends TableName>(
  table: string,
  fields: Record<keyof WireRecords[K], Field>,
): RecordDefinition {
  return { table, fields };
}

/**
 * The only place that knows both the records of the app and the tables of the database. All SQL for
 * reading and writing records is made from it (`statements.ts`).
 */
export const DEFINITIONS: Readonly<Record<TableName, RecordDefinition>> = {
  attachments: define<'attachments'>('attachments', {
    id,
    name: value('name'),
    mimeType: value('mime_type'),
    size: value('size'),
    sha256: value('sha256'),
    createdAt: value('created_at'),
  }),
  drawings: define<'drawings'>('drawings', {
    id,
    content: value('content'),
    preview: json('preview'),
    conflicts: value('conflicts'),
    plainText: value('plain_text'),
    ...timestamps,
  }),
  documents: define<'documents'>('documents', {
    id,
    format: value('format'),
    formatVersion: value('format_version'),
    blocks: value('blocks'),
    plainText: value('plain_text'),
    ...timestamps,
  }),
  topics: define<'topics'>('topics', {
    id,
    name: value('name'),
    color: value('color'),
    parentId: value('parent_id'),
    order: value('sort_order'),
    ...timestamps,
  }),
  concepts: define<'concepts'>('concepts', {
    id,
    title: value('title'),
    otherNames: json('other_names'),
    topicIds: ids('concept_topics', 'concept_id', 'topic_id'),
    status: value('status'),
    priority: value('priority'),
    documentId: value('document_id'),
    typeId: value('type_id'),
    missed: value('missed'),
    lastResult: value('last_result'),
    practicedAt: value('practiced_at'),
    practiceCount: value('practice_count'),
    values: json('field_values'),
    ...timestamps,
    datesSetAt: value('dates_set_at'),
  }),
  relationshipTypes: define<'relationshipTypes'>('relationship_types', {
    id,
    name: value('name'),
    inverseName: value('inverse_name'),
    directed: boolean('directed'),
    color: value('color'),
    line: value('line'),
    order: value('sort_order'),
    ...timestamps,
  }),
  relationships: define<'relationships'>('relationships', {
    id,
    sourceId: value('source_id'),
    targetId: value('target_id'),
    typeId: value('type_id'),
    directed: boolean('directed'),
    label: value('label'),
    note: value('note'),
    ...timestamps,
  }),
  fields: define<'fields'>('fields', {
    id,
    name: value('name'),
    holds: value('holds'),
    isMultiple: boolean('is_multiple'),
    order: value('sort_order'),
    ...timestamps,
  }),
  choices: define<'choices'>('choices', {
    id,
    fieldId: value('field_id'),
    name: value('name'),
    color: value('color'),
    order: value('sort_order'),
    ...timestamps,
  }),
  folders: define<'folders'>('folders', {
    id,
    name: value('name'),
    parentId: value('parent_id'),
    order: value('sort_order'),
    ...timestamps,
  }),
  tableViews: define<'tableViews'>('table_views', {
    id,
    folderId: value('folder_id'),
    name: value('name'),
    filter: json('filter'),
    columns: json('columns'),
    layout: json('layout'),
    defaults: json('defaults'),
    practiceOrder: value('practice_order'),
    order: value('sort_order'),
    ...timestamps,
  }),
  practiceResults: define<'practiceResults'>('practice_results', {
    id,
    conceptId: value('concept_id'),
    practicedAt: value('practiced_at'),
    rating: value('rating'),
    previousRating: value('previous_rating'),
    ...timestamps,
  }),
};
