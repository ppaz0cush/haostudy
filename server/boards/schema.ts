import { z } from '@hono/zod-openapi';
import {
  BOARD_FIELDS,
  COLORS,
  drawingOf,
  frameOf,
  NODE_SHAPES,
  type BoardFrame,
  type BoardNode,
} from '@/domain';
import { connectionSchema } from '../connections/schema';
import {
  dates,
  foundPageOf,
  idList,
  includeQuery,
  listOf,
  named,
  pageQuery,
  versionField,
} from '../http/schemas';
import {
  changeOfDates,
  priorityField,
  priorityFilter,
  linkMatch,
  topicFilter,
  subpageFilter,
  subpageIdsField,
  topicIdsField,
} from '../shared/fields';
import { advancedFilter, wordsFilter } from '../shared/conditions';
import { datesFilter } from '../shared/dates';
import { conceptRefSchema, parseConceptRef, selectConceptRef } from '../shared/concept-ref';
import type { Complete, Found, Selection } from '../shared/selection';

const content = {
  name: z.string().trim().min(1).meta({ description: 'What it shows, in a few words' }),
  description: z.string().meta({ description: 'What it is about, in one or two sentences' }),
  topicIds: topicIdsField,
  subpageIds: subpageIdsField,
  priority: priorityField,
};

const boardType = z.enum(['graph', 'drawing', 'mindmap']).meta({
  description:
    'graph: concepts and the connections between them. drawing: shapes, words and arrows, which can link to concepts and questions. mindmap: topics that branch from one in the middle, and can link to concepts and questions, too. It never changes',
});

export const boardSchema = named(
  'Board',
  z
    .object({
      id: z.string(),
      version: versionField,
      type: boardType,
      ...content,
      hiddenConnectionIds: idList.meta({
        description: 'A board draws every connection between its concepts, except these',
      }),
      drawingId: z.string().nullable().meta({
        description:
          'Of a drawing or mindmap, what is drawn: see GET /drawings/{id}/elements. Null for a graph',
      }),
      ...dates,
    })
    .meta({
      description:
        'A picture that the user arranges: some concepts with the connections between them, a drawing or a mindmap. A concept can be on many boards, once on each',
    }),
  {
    id: 'brd_reading',
    version: '412-3f9a1c07',
    type: 'graph',
    name: 'Reading fast',
    description: 'What to do before buying a bigger database',
    topicIds: ['top_caching'],
    subpageIds: [],
    priority: 'high',
    hiddenConnectionIds: [],
    drawingId: null,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type BoardAnswer = z.output<typeof boardSchema>;
export const boardPageSchema = foundPageOf(boardSchema);

export const boardQuery = z.strictObject({
  text: wordsFilter,
  subpageId: subpageFilter,
  topicIds: topicFilter,
  topicMatch: linkMatch('topicIds'),
  conceptIds: listOf(z.string(), 'Ids of concepts that are on the board'),
  conceptMatch: linkMatch('conceptIds'),
  priority: priorityFilter,
  ...datesFilter,
  advanced: advancedFilter(BOARD_FIELDS),
  sort: z.enum(['modified', 'created', 'title']).default('modified').meta({
    description: 'modified and created: the newest first. title: by name',
  }),
  ...pageQuery,
});
export type BoardFilter = z.output<typeof boardQuery>;

const nodeSchema = named(
  'Node',
  z
    .object({
      conceptId: z.string().meta({
        description: 'The id of the concept. It is on a board only once',
      }),
      ...conceptRefSchema.omit({ id: true }).shape,
      x: z.number().meta({ description: 'The left edge. Larger is further to the right' }),
      y: z.number().meta({ description: 'The upper edge. Larger is further down' }),
      width: z.number(),
      height: z.number(),
      shape: z.enum(NODE_SHAPES),
      color: z.enum(COLORS).nullable().meta({
        description: 'Null: the color of the first topic of the concept',
      }),
      frameId: z.string().nullable().meta({ description: 'The frame that it is in, or null' }),
    })
    .meta({ description: 'The place and the look of a concept on one board' }),
  {
    conceptId: 'cpt_cache_aside',
    title: 'Cache-aside',
    archivedAt: null,
    x: 0,
    y: 0,
    width: 160,
    height: 42,
    shape: 'rounded',
    color: null,
    frameId: null,
  },
);
type NodeAnswer = z.output<typeof nodeSchema>;

const frameSchema = named(
  'Frame',
  z
    .object({
      id: z.string(),
      title: z.string().meta({ description: 'What belongs together there' }),
      color: z.enum(COLORS).meta({ description: 'Of its background' }),
      x: z.number().meta({ description: 'The left edge' }),
      y: z.number().meta({ description: 'The upper edge. The title stands above it' }),
      width: z.number(),
      height: z.number(),
      conceptIds: idList.meta({ description: 'The concepts that are in it' }),
    })
    .meta({
      description:
        'A titled area with a background that groups concepts on one board. It says nothing about the concepts themselves',
    }),
  {
    id: 'frm_reading',
    title: 'Before the database',
    color: 'blue',
    x: -24,
    y: -24,
    width: 480,
    height: 320,
    conceptIds: ['cpt_cache_aside'],
  },
);
type FrameAnswer = z.output<typeof frameSchema>;

const PARTS = ['nodes', 'frames', 'connections'] as const;
export type BoardPart = (typeof PARTS)[number];
export const boardParts = z.strictObject(includeQuery(PARTS));

export const boardDetailSchema = named(
  'BoardDetail',
  boardSchema.extend({
    nodes: z.array(nodeSchema).optional().meta({ description: 'The concepts on the board' }),
    frames: z.array(frameSchema).optional().meta({ description: 'The frames on the board' }),
    connections: z.array(connectionSchema).optional().meta({
      description: 'What it draws between them, without the hidden ones',
    }),
  }),
  {
    ...(boardSchema.meta()?.example as BoardAnswer),
    nodes: [nodeSchema.meta()?.example as NodeAnswer],
    frames: [frameSchema.meta()?.example as FrameAnswer],
    connections: [],
  },
);
export type BoardDetail = z.output<typeof boardDetailSchema>;

export const boardChangeSchema = named(
  'BoardChange',
  z
    .strictObject({ ...content, ...changeOfDates })
    .partial()
    .meta({
      description: 'Only what is sent changes',
    }),
  { name: 'Reading fast' },
);
export type BoardChange = z.output<typeof boardChangeSchema>;

export function toBoard({ version, value }: Found<'boards'>): BoardAnswer {
  const drawingId = drawingOf(value);
  const type: BoardAnswer['type'] = !drawingId ? 'graph' : value.isMindmap ? 'mindmap' : 'drawing';
  return {
    id: value.id,
    version,
    type,
    name: value.name,
    description: value.description,
    topicIds: [...value.topicIds],
    subpageIds: [...value.subpageIds],
    priority: value.priority,
    hiddenConnectionIds: [...value.hiddenRelationshipIds],
    drawingId,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  } satisfies Complete<
    'boards',
    'datesSetAt' | 'hiddenRelationshipIds' | 'drawingIds' | 'isMindmap'
  >;
}

export const NODE_CONCEPT: Selection['also'] = { concept: selectConceptRef('t.concept_id') };

export function toNode(
  { value, also }: Pick<Found<'boardNodes'>, 'value' | 'also'>,
  frames: readonly BoardFrame[],
): NodeAnswer {
  const { conceptId: id, x, y, width, height, shape, color } = value;
  const { title, archivedAt } = parseConceptRef(id, also.concept);
  return {
    conceptId: id,
    title,
    archivedAt,
    x,
    y,
    width,
    height,
    shape,
    color,
    frameId: frameOf(value, idsOf(frames))?.id ?? null,
  } satisfies Complete<'boardNodes', 'id' | 'boardId' | 'createdAt' | 'updatedAt'>;
}

const idsOf = (frames: readonly BoardFrame[]) => ({
  get: (id: string) => frames.find((frame) => frame.id === id),
});

export function toFrame(frame: BoardFrame, nodes: readonly BoardNode[]): FrameAnswer {
  const { id, title, color, x, y, width, height } = frame;
  return {
    id,
    title,
    color,
    x,
    y,
    width,
    height,
    conceptIds: nodes
      .filter((node) => frameOf(node, idsOf([frame])))
      .map(({ conceptId: inside }) => inside),
  } satisfies Complete<'boardFrames', 'boardId' | 'createdAt' | 'updatedAt'>;
}
