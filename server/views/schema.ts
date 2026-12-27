import { z } from '@hono/zod-openapi';
import { conditionsSchema } from '@/contract';
import {
  LINK_MATCHES,
  NO_CONDITIONS,
  PRIORITIES,
  QUESTION_FIELDS,
  CONCEPT_FIELDS,
  STATUSES,
} from '@/domain';
import { dates, named, pageOf, versionField } from '../http/schemas';
import type { Complete, Found } from '../shared/selection';

const ids = z.array(z.string());
const filterSchema = z
  .object({
    text: z.string().meta({
      description: 'Words in the title or description. GET /search finds what has them',
    }),
    topicIds: ids,
    topicMatch: z.enum(LINK_MATCHES),
    conceptIds: ids.optional().meta({ description: 'Only for questions and boards' }),
    conceptMatch: z
      .enum(LINK_MATCHES)
      .optional()
      .meta({ description: 'Only for questions and boards' }),
    statuses: z.array(z.enum(STATUSES)).optional().meta({ description: 'Not for boards' }),
    priorities: z.array(z.enum(PRIORITIES)).optional().meta({ description: 'Not for boards' }),
    confidences: z.array(z.int()).optional().meta({
      description: 'Only for questions. 0 stands for "not rated"',
    }),
    notReviewedForDays: z.number().nullable().optional().meta({
      description: 'Only for questions. Those never reviewed are included',
    }),
    document: z.enum(['any', 'with', 'without']).optional().meta({
      description: 'Only for concepts: whether there is a text',
    }),
    answer: z.enum(['any', 'with', 'without']).optional().meta({
      description: 'Only for questions: whether there is an answer',
    }),
    connections: z.enum(['any', 'isolated']).optional().meta({
      description: 'Only for concepts. isolated: those without any connection',
    }),
    archived: z.boolean().optional().meta({ description: 'Not for boards' }),
    advanced: conditionsSchema([...new Set([...QUESTION_FIELDS, ...CONCEPT_FIELDS])]).meta({
      description:
        'Conditions that apply in addition. Send them as they are, as JSON, in the parameter `advanced` of GET /concepts, GET /questions or GET /boards',
    }),
  })
  .meta({
    description:
      'What the table shows. An empty list means "all". GET /concepts, GET /questions and GET /boards have the same filters, with the names status, priority, confidence and isolated for statuses, priorities, confidences and connections',
  });

export const viewSchema = named(
  'View',
  z
    .object({
      id: z.string(),
      version: versionField,
      name: z.string(),
      of: z.enum(['concepts', 'questions', 'boards']),
      subpageIds: z.array(z.string()).meta({
        description:
          'The subpages that have it as a tab, for what is on them. Empty: it is about everything',
      }),
      filter: filterSchema,
      ...dates,
    })
    .meta({ description: 'A selection of concepts, questions or boards that the user has saved' }),
  {
    id: 'viw_weak',
    version: '412-3f9a1c07',
    name: 'Caching, still weak',
    of: 'questions',
    subpageIds: [],
    filter: {
      text: '',
      topicIds: ['top_caching'],
      topicMatch: 'any',
      conceptIds: [],
      conceptMatch: 'any',
      statuses: [],
      priorities: ['high'],
      confidences: [0, 1, 2, 3],
      notReviewedForDays: null,
      answer: 'any',
      archived: false,
      advanced: {
        combinator: 'and',
        rules: [{ field: 'topics', operator: 'none', value: ['top_spring'], muted: false }],
      },
    },
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type ViewAnswer = z.output<typeof viewSchema>;
export const viewPageSchema = pageOf(viewSchema);

export const toView = ({ version, value }: Found<'savedViews'>): ViewAnswer => {
  const { id, name, scope, subpageIds, filter, createdAt, updatedAt } = value;
  return {
    id,
    version,
    name,
    of: scope,
    subpageIds: [...subpageIds],
    filter: { ...filter, advanced: filter.advanced ?? NO_CONDITIONS },
    createdAt,
    updatedAt,
  } satisfies Complete<'savedViews', 'scope' | 'layout' | 'order'>;
};
