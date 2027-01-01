import type { TableName, WireRecords } from '@/contract';

/** How one field of a record is stored. */
export type Field = { kind: 'value' | 'boolean' | 'json'; column: string } | ListField;

/** A list of ids: one row each, in a table of its own. */
export interface ListField {
  kind: 'ids';
  table: string;
  owner: string;
  item: string;
  /** Where the ids come from, if the database does not make sure that they still exist. */
  mayBeGoneFrom?: string;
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

/** A condition for the row `l` of a list. What does not exist any more is left out of the record. */
export const stillExists = ({ item, mayBeGoneFrom }: ListField): string =>
  mayBeGoneFrom
    ? `EXISTS (SELECT 1 FROM ${mayBeGoneFrom} x WHERE x.workspace_id = l.workspace_id AND x.id = l.${item})`
    : 'true';

const id = value('id');
const timestamps = { createdAt: value('created_at'), updatedAt: value('updated_at') };
const archivedAt = value('archived_at');
const datesSetAt = value('dates_set_at');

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
    description: value('description'),
    color: value('color'),
    parentId: value('parent_id'),
    fundamentalConceptIds: ids('topic_fundamentals', 'topic_id', 'concept_id'),
    order: value('sort_order'),
    ...timestamps,
  }),
  subpages: define<'subpages'>('subpages', {
    id,
    scope: value('scope'),
    parentId: value('parent_id'),
    name: value('name'),
    order: value('sort_order'),
    ...timestamps,
  }),
  concepts: define<'concepts'>('concepts', {
    id,
    title: value('title'),
    description: value('description'),
    topicIds: ids('concept_topics', 'concept_id', 'topic_id'),
    subpageIds: ids('concept_subpages', 'concept_id', 'subpage_id'),
    status: value('status'),
    priority: value('priority'),
    documentId: value('document_id'),
    archivedAt,
    typeId: value('type_id'),
    missed: value('missed'),
    lastResult: value('last_result'),
    practicedAt: value('practiced_at'),
    practiceCount: value('practice_count'),
    values: json('field_values'),
    ...timestamps,
    datesSetAt,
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
  boards: define<'boards'>('boards', {
    id,
    name: value('name'),
    description: value('description'),
    topicIds: ids('board_topics', 'board_id', 'topic_id'),
    subpageIds: ids('board_subpages', 'board_id', 'subpage_id'),
    priority: value('priority'),
    hiddenRelationshipIds: ids('board_hidden_relationships', 'board_id', 'relationship_id'),
    drawingIds: ids('board_drawings', 'board_id', 'drawing_id'),
    isMindmap: boolean('is_mindmap'),
    ...timestamps,
    datesSetAt,
  }),
  boardFrames: define<'boardFrames'>('board_frames', {
    id,
    boardId: value('board_id'),
    title: value('title'),
    color: value('color'),
    x: value('x'),
    y: value('y'),
    width: value('width'),
    height: value('height'),
    ...timestamps,
  }),
  boardNodes: define<'boardNodes'>('board_nodes', {
    id,
    boardId: value('board_id'),
    conceptId: value('concept_id'),
    x: value('x'),
    y: value('y'),
    width: value('width'),
    height: value('height'),
    shape: value('shape'),
    color: value('color'),
    frameId: value('frame_id'),
    ...timestamps,
  }),
  questions: define<'questions'>('questions', {
    id,
    title: value('title'),
    note: value('note'),
    answerDocumentId: value('answer_document_id'),
    topicIds: ids('question_topics', 'question_id', 'topic_id'),
    subpageIds: ids('question_subpages', 'question_id', 'subpage_id'),
    conceptIds: ids('question_concepts', 'question_id', 'concept_id'),
    status: value('status'),
    priority: value('priority'),
    difficulty: value('difficulty'),
    confidence: value('confidence'),
    lastReviewedAt: value('last_reviewed_at'),
    reviewCount: value('review_count'),
    archivedAt,
    ...timestamps,
    datesSetAt,
  }),
  questionReviews: define<'questionReviews'>('question_reviews', {
    id,
    questionId: value('question_id'),
    reviewedAt: value('reviewed_at'),
    confidence: value('confidence'),
    previousConfidence: value('previous_confidence'),
  }),
  attempts: define<'attempts'>('attempts', {
    id,
    questionId: value('question_id'),
    documentId: value('document_id'),
    reviewId: value('review_id'),
    plannedMinutes: value('planned_minutes'),
    seconds: value('seconds'),
    ...timestamps,
  }),
  savedViews: define<'savedViews'>('saved_views', {
    id,
    scope: value('scope'),
    name: value('name'),
    filter: json('filter'),
    layout: json('layout'),
    subpageIds: ids('saved_view_subpages', 'view_id', 'subpage_id'),
    order: value('sort_order'),
    ...timestamps,
  }),
  templates: define<'templates'>('templates', {
    id,
    name: value('name'),
    documentId: value('document_id'),
    // A topic can be deleted by the version before, which does not know this list.
    topicIds: { ...ids('template_topics', 'template_id', 'topic_id'), mayBeGoneFrom: 'topics' },
    order: value('sort_order'),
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
    documentId: value('document_id'),
    seconds: value('seconds'),
    ...timestamps,
  }),
};

/**
 * Lists that no record has any more: the links to other websites, until version 14 of the data format. The version before
 * reads these tables after going back to it, so they stay as they are. Only when a record is deleted, its rows go with it,
 * because the database would refuse otherwise.
 */
export const UNUSED_LISTS: {
  readonly [K in TableName]?: readonly { table: string; owner: string }[];
} = {
  concepts: [{ table: 'concept_references', owner: 'concept_id' }],
  questions: [{ table: 'question_references', owner: 'question_id' }],
};
