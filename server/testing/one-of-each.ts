import { env } from 'cloudflare:workers';
import type { RecordChange, TableName, WireRecords } from '@/contract';
import { EMPTY_TABLE_FILTER, FIRST_LAYOUT, FIRST_SPACE, type DocBlock, type Space } from '@/domain';
import { whyNever } from '../workspaces/spaces';
import type { Program } from './program';
import { sceneOf } from './scene';

const createdAt = '2026-01-02T03:04:05.678Z';
const updatedAt = '2026-02-03T04:05:06.789Z';
const stamps = { createdAt, updatedAt };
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
    color: 'red',
    parentId: null,
    order: 1,
    ...stamps,
  },
  concepts: {
    id: 'cpt_1',
    title: 'Cache-aside',
    otherNames: ['Lazy loading'],
    topicIds,
    status: 'learning',
    priority: 'high',
    documentId: 'doc_1',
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
    ...stamps,
  },
};

const { attachments, concepts, fields, folders } = ONE_OF_EACH;
const change = (table: TableName, value: WireRecords[TableName]) =>
  ({ table, id: value.id, value }) as unknown as RecordChange;

const ALL = [
  change('fields', { ...fields, id: 'fld_2', name: 'Source', holds: 'text', isMultiple: false }),
  change('folders', { ...folders, id: 'fol_0', parentId: null }),
  change('concepts', { ...concepts, id: 'cpt_2', documentId: null }),
  ...Object.entries(ONE_OF_EACH).map(([table, value]) => change(table as TableName, value)),
];

/** Saves what this workspace can have of them, with what they refer to. `reworded` can give them other words there. */
export async function storeOneOfEach(
  { store }: Pick<Program, 'store'>,
  space: Space = FIRST_SPACE,
  reworded = (json: string): string => json,
): Promise<void> {
  const { sha256, size } = attachments;
  await env.DB.prepare("INSERT OR IGNORE INTO files VALUES (?1, ?2, '')").bind(sha256, size).run();
  await env.FILES.put(`files/${sha256}`, '<svg></svg>');
  const possible = ALL.filter(({ table, value }) => !whyNever(space, table, value));
  await store(JSON.parse(reworded(JSON.stringify(possible))) as RecordChange[]);
}
