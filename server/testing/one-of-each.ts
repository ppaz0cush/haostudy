import { env } from 'cloudflare:workers';
import type { RecordChange, TableName, WireRecords } from '@/contract';
import {
  EMPTY_CONCEPT_FILTER,
  EMPTY_QUESTION_FILTER,
  EMPTY_TABLE_FILTER,
  FIRST_LAYOUT,
  isNewSpace,
  type DocBlock,
  type Space,
} from '@/domain';
import { whyNever } from '../workspaces/spaces';
import type { Program } from './program';
import { sceneOf } from './scene';

const createdAt = '2026-01-02T03:04:05.678Z';
const updatedAt = '2026-02-03T04:05:06.789Z';
const stamps = { createdAt, updatedAt };
const archivedAt = updatedAt;
const datesSetAt = updatedAt;
const topicIds = ['top_1'];

const drawing = sceneOf([
  { id: 'server', type: 'frame', words: 'Máy chủ', x: -50, y: -50, width: 300, height: 180 },
  {
    id: 'cache',
    words: 'Cache',
    colors: ['#1971c2', '#a5d8ff'],
    inside: 'server',
    link: '/concepts/cpt_1',
  },
  { id: 'client', type: 'ellipse', words: 'Client', y: 300 },
  { id: 'get', type: 'arrow', words: 'GET', from: 'client', to: 'cache' },
]);

const paragraph = (words: string, ...children: DocBlock[]): DocBlock => ({
  id: 'b_1',
  type: 'paragraph',
  props: { textColor: 'red' },
  content: [
    { type: 'text', text: words, styles: {} },
    { type: 'link', href: '/concepts/cpt_2', content: [{ type: 'text', text: '', styles: {} }] },
  ],
  children,
});

/** One record of each kind with something in every field. They belong together, and the compiler asks for a new kind or field. */
export const ONE_OF_EACH: { [K in TableName]: Required<WireRecords[K]> } = {
  attachments: {
    id: 'att_1',
    name: 'sơ đồ.svg',
    mimeType: 'image/svg+xml',
    size: 11,
    sha256: 'a'.repeat(64),
    createdAt,
  },
  drawings: {
    id: 'drw_1',
    content: JSON.stringify(drawing),
    preview: { attachmentId: 'att_1', width: 100, height: 50, contentKey: 'k' },
    conflicts: '[]',
    plainText: drawing.plainText,
    ...stamps,
  },
  documents: {
    id: 'doc_1',
    format: 'blocks',
    formatVersion: 1,
    blocks: JSON.stringify([
      paragraph('Đọc trước 🚀', { ...paragraph('Inside'), id: 'b_2' }),
      { id: 'b_3', type: 'drawing', props: { drawingId: 'drw_1' }, children: [] },
    ]),
    plainText: 'Đọc trước 🚀 Inside',
    ...stamps,
  },
  topics: {
    id: 'top_1',
    name: 'Caching',
    description: 'Copies',
    color: 'red',
    parentId: null,
    fundamentalConceptIds: ['cpt_1'],
    order: 1,
    ...stamps,
  },
  subpages: {
    id: 'sub_1',
    scope: 'questions',
    parentId: 'sub_0',
    name: 'Basics',
    order: 1,
    ...stamps,
  },
  concepts: {
    id: 'cpt_1',
    title: 'Cache-aside',
    description: 'Reads the cache first',
    topicIds,
    subpageIds: ['sub_2'],
    status: 'learning',
    priority: 'high',
    documentId: 'doc_1',
    archivedAt,
    typeId: 'cho_1',
    missed: 'The writes',
    lastResult: 'partly',
    practicedAt: updatedAt,
    practiceCount: 1,
    values: { fld_2: 'From a book' },
    datesSetAt,
    ...stamps,
  },
  relationshipTypes: {
    id: 'rlt_1',
    name: 'uses',
    inverseName: 'used by',
    directed: true,
    color: 'blue',
    line: 'dashed',
    order: 1,
    ...stamps,
  },
  relationships: {
    id: 'rel_1',
    sourceId: 'cpt_1',
    targetId: 'cpt_2',
    typeId: 'rlt_1',
    directed: true,
    label: 'for reading',
    note: 'Only when it is cold',
    ...stamps,
  },
  boards: {
    id: 'brd_1',
    name: 'Reading fast',
    description: 'Overview',
    subpageIds: ['sub_3'],
    topicIds,
    priority: 'high',
    hiddenRelationshipIds: ['rel_1'],
    drawingIds: ['drw_1'],
    isMindmap: false,
    datesSetAt,
    ...stamps,
  },
  boardFrames: {
    id: 'frm_1',
    boardId: 'brd_1',
    title: 'In memory',
    color: 'blue',
    x: 0,
    y: 0,
    width: 300,
    height: 200,
    ...stamps,
  },
  boardNodes: {
    id: 'nod_1',
    boardId: 'brd_1',
    conceptId: 'cpt_1',
    x: 10,
    y: 20,
    width: 200,
    height: 60,
    shape: 'pill',
    color: 'red',
    frameId: 'frm_1',
    ...stamps,
  },
  questions: {
    id: 'qst_1',
    title: 'When to use a cache?',
    note: 'Think of writes',
    answerDocumentId: 'doc_2',
    subpageIds: ['sub_1'],
    topicIds,
    conceptIds: ['cpt_1'],
    status: 'learning',
    priority: 'high',
    difficulty: 'hard',
    confidence: 3,
    lastReviewedAt: updatedAt,
    reviewCount: 1,
    archivedAt,
    datesSetAt,
    ...stamps,
  },
  questionReviews: {
    id: 'rev_1',
    questionId: 'qst_1',
    reviewedAt: updatedAt,
    confidence: 3,
    previousConfidence: 2,
  },
  attempts: {
    id: 'atm_1',
    questionId: 'qst_1',
    documentId: 'doc_3',
    reviewId: 'rev_1',
    plannedMinutes: 45,
    seconds: 600,
    ...stamps,
  },
  savedViews: {
    id: 'viw_1',
    scope: 'questions',
    name: 'Để ôn',
    filter: {
      ...EMPTY_QUESTION_FILTER,
      topicIds: ['top_1'],
      advanced: {
        combinator: 'and',
        rules: [{ field: 'topics', operator: 'filled', value: [], muted: false }],
      },
    },
    layout: {
      display: 'table',
      sorting: [{ id: 'reviewed', desc: false }],
      hiddenColumns: [],
      columnOrder: [],
      columnWidths: {},
      groupBy: null,
    },
    subpageIds: ['sub_1'],
    order: 1,
    ...stamps,
  },
  templates: {
    id: 'tpl_1',
    name: 'Design',
    documentId: 'doc_4',
    topicIds: ['top_1'],
    order: 1,
    ...stamps,
  },
  fields: { id: 'fld_1', name: 'Type', holds: 'choices', isMultiple: true, order: 1, ...stamps },
  choices: { id: 'cho_1', fieldId: 'fld_1', name: 'paper', color: 'red', order: 1, ...stamps },
  folders: { id: 'fol_1', name: 'Reading', parentId: 'fol_0', order: 1, ...stamps },
  tableViews: {
    id: 'tbv_1',
    folderId: 'fol_1',
    name: 'Papers',
    filter: { ...EMPTY_TABLE_FILTER, typeIds: ['cho_1'] },
    columns: ['title', 'field:fld_2'],
    layout: FIRST_LAYOUT,
    defaults: { priority: 'high', topicIds: ['top_1'], values: { fld_2: 'a book' } },
    practiceOrder: 'weak',
    order: 1,
    ...stamps,
  },
  practiceResults: {
    id: 'res_1',
    conceptId: 'cpt_1',
    practicedAt: updatedAt,
    rating: 'partly',
    previousRating: 'no',
    documentId: 'doc_5',
    seconds: 600,
    ...stamps,
  },
};

const { attachments, documents, subpages, concepts, savedViews, fields, folders } = ONE_OF_EACH;
const change = (table: TableName, value: WireRecords[TableName]) =>
  ({ table, id: value.id, value }) as unknown as RecordChange;

const ALL = [
  ...['doc_2', 'doc_3', 'doc_4', 'doc_5'].map((id) => change('documents', { ...documents, id })),
  change('subpages', { ...subpages, id: 'sub_0', parentId: null }),
  change('fields', { ...fields, id: 'fld_2', name: 'Source', holds: 'text', isMultiple: false }),
  change('folders', { ...folders, id: 'fol_0', parentId: null }),
  change('subpages', { ...subpages, id: 'sub_2', scope: 'concepts', parentId: null }),
  change('subpages', { ...subpages, id: 'sub_3', scope: 'boards', parentId: null }),
  change('concepts', { ...concepts, id: 'cpt_2', documentId: null }),
  ...Object.entries(ONE_OF_EACH).map(([table, value]) => change(table as TableName, value)),
];

/** What a workspace can have of them, with the same ids everywhere. In Draft and the Wiki, the page and the view of questions are for concepts. */
const possibleIn = (space: Space): RecordChange[] => {
  const possible = ALL.filter(({ table, value }) => !whyNever(space, table, value));
  if (space === 'main') return possible;
  // There are no pages on which a concept could be.
  if (isNewSpace(space)) {
    return [
      ...possible.filter(({ table }) => table !== 'concepts'),
      change('concepts', { ...concepts, id: 'cpt_2', documentId: null, subpageIds: [] }),
      change('concepts', { ...concepts, subpageIds: [] }),
    ];
  }
  return [
    ...possible,
    change('subpages', { ...subpages, id: 'sub_0', scope: 'concepts', parentId: null }),
    change('subpages', { ...subpages, scope: 'concepts' }),
    change('savedViews', { ...savedViews, scope: 'concepts', filter: EMPTY_CONCEPT_FILTER }),
  ];
};

/** Saves what this workspace can have of them, with what they refer to. `reworded` can give them other words there. */
export async function storeOneOfEach(
  { store }: Pick<Program, 'store'>,
  space: Space = 'main',
  reworded = (json: string): string => json,
): Promise<void> {
  const { sha256, size } = attachments;
  await env.DB.prepare("INSERT OR IGNORE INTO files VALUES (?1, ?2, '')").bind(sha256, size).run();
  await env.FILES.put(`files/${sha256}`, '<svg></svg>');
  await store(JSON.parse(reworded(JSON.stringify(possibleIn(space)))) as RecordChange[]);
}
