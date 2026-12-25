import { z } from '@hono/zod-openapi';
import { STATUSES } from '@/domain';
import { listOf, named } from '../http/schemas';

export const graphQuery = z.strictObject({
  of: z.string().meta({
    description: 'The id of the concept or question to start from',
    example: 'cpt_redis',
  }),
  depth: z.coerce.number().int().min(1).max(4).default(1).meta({
    description:
      'How many steps to go. Start with 1: two steps already reach a large part of a well connected workspace',
  }),
  direction: z.enum(['any', 'outgoing', 'incoming']).default('any').meta({
    description:
      'outgoing: only follow connections from their source to their target, for example what something uses. incoming: the other way. Connections without a direction count as both',
  }),
  kindIds: listOf(z.string(), 'Only follow connections of these kinds, see GET /connection-kinds'),
  limit: z.coerce.number().int().min(1).max(300).default(60).meta({
    description:
      'How many concepts to return at most. The nearest ones and those with the most connections remain',
  }),
});
export type GraphRequest = z.output<typeof graphQuery>;

const graphConceptSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  status: z.enum(STATUSES),
  topicIds: z.array(z.string()),
  steps: z.int().meta({ description: 'How far it is from the start, which has 0' }),
});

const graphConnectionSchema = z.object({
  id: z.string(),
  sourceId: z.string(),
  says: z.string().meta({ description: 'Read it as: source, says, target' }),
  targetId: z.string(),
  kindId: z.string(),
  directed: z.boolean(),
});

export const graphSchema = named(
  'Graph',
  z.object({
    start: z.object({
      id: z.string(),
      type: z.enum(['concept', 'question']),
      title: z.string(),
    }),
    concepts: z.array(graphConceptSchema).meta({
      description:
        'The nearest first, without archived ones. The concepts of a question are one step away from it',
    }),
    connections: z.array(graphConnectionSchema).meta({
      description: 'All connections between these concepts, of the kinds that you asked for',
    }),
    total: z.int().meta({ description: 'How many concepts there are without the limit' }),
  }),
  {
    start: { id: 'cpt_redis', type: 'concept', title: 'Redis' },
    concepts: [
      {
        id: 'cpt_redis',
        title: 'Redis',
        description: 'Data structures in memory, reachable over the network',
        status: 'solid',
        topicIds: ['top_caching'],
        steps: 0,
      },
      {
        id: 'cpt_cache_aside',
        title: 'Cache-aside',
        description: 'The application fills the cache itself',
        status: 'learning',
        topicIds: ['top_caching'],
        steps: 1,
      },
    ],
    connections: [
      {
        id: 'rel_01',
        sourceId: 'cpt_cache_aside',
        says: 'uses',
        targetId: 'cpt_redis',
        kindId: 'rlt_uses',
        directed: true,
      },
    ],
    total: 2,
  },
);
export type Graph = z.output<typeof graphSchema>;
