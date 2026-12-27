import { z } from '@hono/zod-openapi';
import { named, versionField } from '../http/schemas';

const topicSchema = z.object({
  id: z.string(),
  version: versionField,
  name: z.string(),
  description: z.string(),
  concepts: z.int(),
  questions: z.int(),
  needsPractice: z.int().meta({
    description: 'Questions that are not rated yet, or whose confidence is below 4',
  }),
  notRated: z.int(),
  lastReviewedAt: z.iso.datetime().nullable(),
});

const kindSchema = z.object({
  id: z.string(),
  name: z.string(),
  inverseName: z.string(),
  directed: z.boolean(),
});

const example = {
  meaning: { concept: 'One piece of knowledge …', confidence: 'How well the user …' },
  counts: {
    concepts: 539,
    archivedConcepts: 4,
    questions: 1021,
    archivedQuestions: 2,
    connections: 2379,
    boards: 20,
    drawings: 12,
    files: 12,
  },
  topics: [
    {
      id: 'top_caching',
      version: '412-3f9a1c07',
      name: 'Caching',
      description: 'Keeping copies of data where they are read faster',
      concepts: 24,
      questions: 51,
      needsPractice: 20,
      notRated: 7,
      lastReviewedAt: '2026-12-20T17:05:12.000Z',
    },
  ],
  connectionKinds: [{ id: 'rlt_uses', name: 'uses', inverseName: 'used by', directed: true }],
};

export const overviewSchema = named(
  'Overview',
  z.object({
    meaning: z.record(z.string(), z.string()).meta({
      description: 'What the words in this API stand for, and how things belong together',
    }),
    counts: z.object({
      concepts: z.int().meta({ description: 'Archived ones included, as with questions' }),
      archivedConcepts: z.int(),
      questions: z.int(),
      archivedQuestions: z.int(),
      connections: z.int(),
      boards: z.int(),
      drawings: z.int(),
      files: z.int(),
    }),
    topics: z.array(topicSchema).meta({
      description: 'All topics in the order of the user. The numbers leave out what is archived',
    }),
    connectionKinds: z.array(kindSchema).meta({
      description: 'Everything that a connection can say, in the order of the user',
    }),
  }),
  example,
);
export type Overview = z.output<typeof overviewSchema>;
