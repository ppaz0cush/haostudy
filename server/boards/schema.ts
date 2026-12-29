import { z } from '@hono/zod-openapi';
import { BOARD_FIELDS, COLORS, drawingOf, MIN_NODE_SIZE, NODE_SHAPES } from '@/domain';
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
import { conceptRefSchema, parseConceptRef, selectConceptRef } from '../shared/concept-ref';
import type { Complete, Found, Selection } from '../shared/selection';

const content = {
  name: z.string().trim().min(1).meta({ description: 'What it shows, in a few words' }),
  description: z.string().meta({ description: 'What it is about, in one or two sentences' }),
  topicIds: topicIdsField,
  subpageIds: subpageIdsField,
  priority: priorityField,
  hiddenConnectionIds: idList.meta({
    description:
      'A board draws every connection between its concepts, except these. The list is replaced as a whole',
  }),
};

const kinds = z.enum(['graph', 'drawing']);
const boardType = kinds.meta({
  description:
    'graph: concepts and the connections between them. drawing: shapes, words and arrows, which can link to concepts and questions. It never changes',
});

export const boardSchema = named(
  'Board',
  z
    .object({
      id: z.string(),
      version: versionField,
      type: boardType,
      ...content,
      drawingId: z.string().nullable().meta({
        description:
          'Of a drawing, what is drawn: see GET /drawings/{id}/elements. Null for a graph',
      }),
      ...dates,
    })
    .meta({
      description:
        'A picture that the user arranges: some concepts with the connections between them, or a drawing. A concept can be on many boards, once on each',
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
  advanced: advancedFilter(BOARD_FIELDS),
  sort: z.enum(['modified', 'created', 'title']).default('modified').meta({
    description: 'modified and created: the newest first. title: by name',
  }),
  ...pageQuery,
});
export type BoardFilter = z.output<typeof boardQuery>;

/** Nobody would find a node that is further away. */
const position = z.number().min(-1_000_000).max(1_000_000);
const MOST_WIDE = 10_000;

const appearance = {
  x: position.meta({ description: 'The left edge. Larger is further to the right' }),
  y: position.meta({ description: 'The upper edge. Larger is further down' }),
  width: z
    .number()
    .min(MIN_NODE_SIZE.width)
    .max(MOST_WIDE)
    .meta({ description: 'Usually 104 to 230' }),
  height: z.number().min(MIN_NODE_SIZE.height).max(MOST_WIDE).meta({ description: 'Usually 42' }),
  shape: z.enum(NODE_SHAPES).meta({ description: 'Usually rounded' }),
  color: z.enum(COLORS).nullable().meta({
    description: 'Null: the color of the first topic of the concept',
  }),
};
const conceptId = z.string().meta({
  description: 'The id of the concept. It is on a board only once, so this is how a node is named',
});

export const nodeSchema = named(
  'Node',
  z
    .object({ conceptId, ...conceptRefSchema.omit({ id: true }).shape, ...appearance })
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
  },
);
export type NodeAnswer = z.output<typeof nodeSchema>;

const PARTS = ['nodes', 'connections'] as const;
export type BoardPart = (typeof PARTS)[number];
export const boardParts = z.strictObject(includeQuery(PARTS));

export const boardDetailSchema = named(
  'BoardDetail',
  boardSchema.extend({
    nodes: z.array(nodeSchema).optional().meta({ description: 'The concepts on the board' }),
    connections: z.array(connectionSchema).optional().meta({
      description: 'What it draws between them, without the hidden ones',
    }),
  }),
  {
    ...(boardSchema.meta()?.example as BoardAnswer),
    nodes: [nodeSchema.meta()?.example as NodeAnswer],
    connections: [],
  },
);
export type BoardDetail = z.output<typeof boardDetailSchema>;

const newNodeSchema = named(
  'NewNode',
  z
    .strictObject({ conceptId, ...appearance })
    .partial()
    .required({ conceptId: true })
    .refine(({ x, y }) => (x === undefined) === (y === undefined), 'needs both x and y, or neither')
    .meta({ description: 'Leave out x and y to have a free place found for it' }),
  { conceptId: 'cpt_cache_aside' },
);
export type NewNode = z.output<typeof newNodeSchema>;

const eachOnce = <T extends z.ZodType<readonly { conceptId: string }[]>>(nodes: T) =>
  nodes.refine(
    (list) => new Set(list.map((node) => node.conceptId)).size === list.length,
    'has the same concept twice',
  );

export const newNodesSchema = named(
  'NewNodes',
  z.strictObject({ nodes: eachOnce(z.array(newNodeSchema).min(1)) }),
  { nodes: [{ conceptId: 'cpt_cache_aside' }, { conceptId: 'cpt_redis', x: 240, y: 0 }] },
);

const nodeChangeSchema = named(
  'NodeChange',
  z
    .strictObject({ conceptId, ...appearance })
    .partial()
    .required({ conceptId: true })
    .meta({ description: 'Only what is sent changes' }),
  { conceptId: 'cpt_redis', x: 240, y: 120 },
);
export type NodeChange = z.output<typeof nodeChangeSchema>;

export const nodeChangesSchema = named(
  'NodeChanges',
  z.strictObject({ nodes: eachOnce(z.array(nodeChangeSchema).min(1)) }),
  { nodes: [{ conceptId: 'cpt_redis', x: 240, y: 120 }] },
);

export const nodesSchema = named(
  'BoardNodes',
  z.object({
    boardId: z.string(),
    version: versionField.meta({ description: 'The version of the board' }),
    nodes: z.array(nodeSchema),
  }),
  {
    boardId: 'brd_reading',
    version: '413-3f9a1c07',
    nodes: [nodeSchema.meta()?.example as NodeAnswer],
  },
);
export type NodesAnswer = z.output<typeof nodesSchema>;

export const newBoardSchema = named(
  'NewBoard',
  z
    .strictObject(content)
    .omit({ hiddenConnectionIds: true })
    .partial()
    .extend({
      name: content.name,
      type: kinds.optional().meta({
        description:
          'Only for a new one: graph, if you leave it out. A drawing is empty at first, and PATCH /drawings/{id} draws on it, with the `drawingId` of the answer',
      }),
      nodes: eachOnce(z.array(newNodeSchema)).optional(),
    }),
  {
    name: 'Reading fast',
    topicIds: ['top_caching'],
    nodes: [{ conceptId: 'cpt_cache_aside' }, { conceptId: 'cpt_redis' }],
  },
);
export type NewBoard = z.output<typeof newBoardSchema>;

export const boardChangeSchema = named(
  'BoardChange',
  z
    .strictObject({ ...content, ...changeOfDates })
    .partial()
    .meta({ description: 'Only what is sent changes. Concepts are placed at /boards/{id}/nodes' }),
  { name: 'Reading fast' },
);
export type BoardChange = z.output<typeof boardChangeSchema>;

export function toBoard({ version, value }: Found<'boards'>): BoardAnswer {
  const drawingId = drawingOf(value);
  const type: BoardAnswer['type'] = drawingId ? 'drawing' : 'graph';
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
  } satisfies Complete<'boards', 'datesSetAt' | 'hiddenRelationshipIds' | 'drawingIds'>;
}

export const NODE_CONCEPT: Selection['also'] = { concept: selectConceptRef('t.concept_id') };

export function toNode({
  value: { conceptId: id, x, y, width, height, shape, color },
  also,
}: Pick<Found<'boardNodes'>, 'value' | 'also'>): NodeAnswer {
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
  } satisfies Complete<'boardNodes', 'id' | 'boardId' | 'createdAt' | 'updatedAt'>;
}
