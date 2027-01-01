import { z } from '@hono/zod-openapi';
import { STATUSES } from '@/domain';
import { listOf, named } from '../http/schemas';

export const graphQuery = z.strictObject({
  of: z.string().meta({
    description: 'The id of the concept to start from',
    example: 'cpt_redis',
  }),
  depth: z.coerce.number().int().min(1).max(4).default(1).meta({
    description:
      'How many steps to go. Start with 1: two steps already reach a large part of a well connected workspace',
  }),
  direction: z.enum(['any', 'outgoing', 'incoming']).default('any').meta({
    description:
      'outgoing: only follow lines from their source to their target, for example what something uses. incoming: the other way. Lines without a direction count as both',
  }),
  kindIds: listOf(z.string(), 'Only follow lines of these kinds, see GET /line-kinds'),
  limit: z.coerce.number().int().min(1).max(300).default(60).meta({
    description:
      'How many concepts to return at most. The nearest ones and those with the most lines remain',
  }),
});
export type GraphRequest = z.output<typeof graphQuery>;

const graphConceptSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(STATUSES),
  topicIds: z.array(z.string()),
  steps: z.int().meta({ description: 'How far it is from the start, which has 0' }),
});

const graphLineSchema = z.object({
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
      title: z.string(),
    }),
    concepts: z.array(graphConceptSchema).meta({
      description:
        'The nearest first, beginning with the start itself',
    }),
    lines: z.array(graphLineSchema).meta({
      description: 'All lines between these concepts, of the kinds that you asked for',
    }),
    total: z.int().meta({ description: 'How many concepts there are without the limit' }),
  }),
  {
    start: { id: 'cpt_redis', title: 'Redis' },
    concepts: [
      {
        id: 'cpt_redis',
        title: 'Redis',
        status: 'solid',
        topicIds: ['top_caching'],
        steps: 0,
      },
      {
        id: 'cpt_cache_aside',
        title: 'Cache-aside',
        status: 'learning',
        topicIds: ['top_caching'],
        steps: 1,
      },
    ],
    lines: [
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
