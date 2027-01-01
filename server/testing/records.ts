import type { Position, RecordChange, WireRecords } from '@/contract';
import type { DocBlock } from '@/domain';
import { env } from 'cloudflare:workers';
import { saveChanges } from '../workspaces/save';
import { startWorkspace } from './database';

const T = '2026-01-02T03:04:05.678Z';
const stamps = { createdAt: T, updatedAt: T };

/** What a concept has only in Tech and Life. */
export const NO_TYPE = {
  typeId: null,
  missed: '',
  lastResult: null,
  practicedAt: null,
  practiceCount: 0,
  values: {},
} as const;

export const concept = (
  id: string,
  patch: Partial<WireRecords['concepts']> = {},
): RecordChange => ({
  table: 'concepts',
  id,
  value: {
    id,
    title: id,
    description: '',
    topicIds: [],
    subpageIds: [],
    status: 'new',
    priority: 'medium',
    documentId: null,
    archivedAt: null,
    ...NO_TYPE,
    datesSetAt: null,
    ...stamps,
    ...patch,
  },
});

export const question = (
  id: string,
  patch: Partial<WireRecords['questions']> = {},
): RecordChange => ({
  table: 'questions',
  id,
  value: {
    id,
    title: id,
    note: '',
    answerDocumentId: null,
    subpageIds: [],
    topicIds: [],
    conceptIds: [],
    status: 'new',
    priority: 'medium',
    difficulty: 'medium',
    confidence: 3,
    lastReviewedAt: null,
    reviewCount: 0,
    archivedAt: null,
    datesSetAt: null,
    ...stamps,
    ...patch,
  },
});

export const review = (id: string, questionId: string): RecordChange => ({
  table: 'questionReviews',
  id,
  value: { id, questionId, reviewedAt: T, confidence: 3, previousConfidence: 2 },
});

export const attempt = (
  id: string,
  patch: Partial<WireRecords['attempts']> & { questionId: string },
): RecordChange => ({
  table: 'attempts',
  id,
  value: {
    id,
    documentId: null,
    reviewId: null,
    plannedMinutes: 45,
    seconds: 600,
    ...stamps,
    ...patch,
  },
});

export const topic = (id: string): RecordChange => ({
  table: 'topics',
  id,
  value: {
    id,
    name: id,
    description: '',
    color: 'gray',
    parentId: null,
    fundamentalConceptIds: [],
    order: 0,
    ...stamps,
  },
});

export const board = (id: string, name = id): RecordChange => ({
  table: 'boards',
  id,
  value: {
    id,
    name,
    description: '',
    subpageIds: [],
    topicIds: [],
    priority: 'low',
    hiddenRelationshipIds: [],
    drawingIds: [],
    isMindmap: false,
    datesSetAt: null,
    ...stamps,
  },
});

export const place = (id: string, boardId: string, conceptId: string): RecordChange => ({
  table: 'boardNodes',
  id,
  value: {
    id,
    boardId,
    conceptId,
    x: 10,
    y: 20,
    width: 200,
    height: 60,
    shape: 'rectangle',
    color: null,
    frameId: null,
    ...stamps,
  },
});

export const kind = (id: string): RecordChange => ({
  table: 'relationshipTypes',
  id,
  value: {
    id,
    name: id,
    inverseName: '',
    directed: true,
    color: 'blue',
    line: 'solid',
    order: 0,
    ...stamps,
  },
});

export const connection = (
  id: string,
  sourceId: string,
  targetId: string,
  typeId = 'rlt_uses',
): RecordChange => ({
  table: 'relationships',
  id,
  value: {
    id,
    sourceId,
    targetId,
    typeId,
    directed: true,
    label: '',
    note: '',
    ...stamps,
  },
});

export const text = (
  id: string,
  content: string,
  showing: readonly string[] = [],
): RecordChange => ({
  table: 'documents',
  id,
  value: {
    id,
    format: 'blocks',
    formatVersion: 1,
    blocks: JSON.stringify([
      {
        id: 'b',
        type: 'paragraph',
        props: {},
        content: [{ type: 'text', text: content, styles: {} }],
        children: [],
      },
      ...showing.map((drawingId) => ({
        id: `b_${drawingId}`,
        type: 'drawing',
        props: { drawingId },
        children: [],
      })),
    ] satisfies DocBlock[]),
    plainText: content,
    ...stamps,
  },
});

/** `updatedAt` is when it was drawn. With the same date it is the same drawing with a new picture, which is no version of its own. */
export const drawing = (id: string, content = '{}', updatedAt = T): RecordChange => ({
  table: 'drawings',
  id,
  value: { id, content, preview: null, conflicts: '[]', plainText: id, ...stamps, updatedAt },
});

export const removal = (table: RecordChange['table'], id: string, step?: string): RecordChange => ({
  table,
  id,
  value: null,
  step,
});

/** Somebody who saves and always knows everything that has happened before. */
export async function startSaving() {
  const { id, known } = await startWorkspace();
  let position: Position = known;
  return {
    id,
    get revision() {
      return position.revision;
    },
    save: async (
      changes: RecordChange[],
      { actor = 'Chrome on Windows', lost = [] }: { actor?: string; lost?: RecordChange[] } = {},
    ) => {
      const batch = crypto.randomUUID();
      const request = { since: position, batch, changes, lost, late: false };
      position = await saveChanges(env.DB, id, request, actor);
      return batch;
    },
    /** After something else than saving has raised the revision. */
    catchUp: async () => {
      position = (await env.DB.prepare('SELECT revision, head FROM workspaces WHERE id = ?1')
        .bind(id)
        .first<Position>())!;
    },
  };
}
