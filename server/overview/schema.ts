import { z } from '@hono/zod-openapi';
import { RESULTS } from '@/domain';
import { named, versionField } from '../http/schemas';

const topicSchema = z.object({
  id: z.string(),
  version: versionField,
  name: z.string(),
  parentId: z.string().nullable(),
  concepts: z.int().meta({
    description: 'How many have exactly this topic. Those of the topics below it are not in it',
  }),
  results: z.partialRecord(z.enum(RESULTS), z.int()).optional().meta({
    description:
      'How many of them he knew how well the last time. never: not practiced, or more than 3 months ago. Only in Tech',
  }),
});

const fieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  holds: z.string(),
  isMultiple: z.boolean(),
  choices: z.array(z.object({ id: z.string(), name: z.string() })),
});

const folderSchema = z.object({
  id: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
  tableViews: z.array(z.object({ id: z.string(), name: z.string() })),
});

const kindSchema = z.object({
  id: z.string(),
  name: z.string(),
  inverseName: z.string(),
  directed: z.boolean(),
});

export const overviewSchema = named(
  'Overview',
  z.object({
    meaning: z.record(z.string(), z.string()).meta({
      description: 'What the words in this API stand for, and how things belong together',
    }),
    counts: z.object({
      concepts: z.int(),
      conceptsOfType: z.record(z.string(), z.int()).meta({
        description: 'How many of them there are of each type, by its name',
      }),
      topics: z.int(),
      lines: z.int(),
      drawings: z.int(),
      files: z.int(),
    }),
    topics: z.array(topicSchema).meta({
      description: 'All topics in the order of their tree: each one is followed by those below it',
    }),
    fields: z.array(fieldSchema).meta({
      description:
        'All fields that the user has made, with their choices. The first one, "fld_type", has the types of concepts',
    }),
    folders: z.array(folderSchema).meta({
      description:
        'The left side of the app: each folder is followed by those in it. With its table views',
    }),
    lineKinds: z.array(kindSchema).meta({ description: 'Everything that a line can say' }),
  }),
  {
    meaning: { concept: 'One thing to learn …', result: 'How well the user …' },
    counts: {
      concepts: 539,
      conceptsOfType: { idea: 300, question: 230, wiki: 9 },
      topics: 41,
      lines: 2379,
      drawings: 12,
      files: 12,
    },
    topics: [
      {
        id: 'top_caching',
        version: '412-3f9a1c07',
        name: 'Caching',
        parentId: null,
        concepts: 24,
        results: { no: 2, partly: 5, good: 10, never: 7 },
      },
    ],
    fields: [
      {
        id: 'fld_type',
        name: 'Type',
        holds: 'choices',
        isMultiple: false,
        choices: [{ id: 'cho_idea', name: 'idea' }],
      },
    ],
    folders: [
      {
        id: 'fol_kafka',
        name: 'Kafka',
        parentId: null,
        tableViews: [{ id: 'tbv_weak', name: 'Kafka weak' }],
      },
    ],
    lineKinds: [{ id: 'rlt_uses', name: 'uses', inverseName: 'used by', directed: true }],
  },
);
export type Overview = z.output<typeof overviewSchema>;
