import { z } from '@hono/zod-openapi';
import { CONCEPT_FIELDS } from '@/domain';
import { connectionSchema } from '../connections/schema';
import { documentSchema, newTextSchema } from '../documents/schema';
import { dates, foundPageOf, includeQuery, named, pageQuery, versionField } from '../http/schemas';
import { questionSchema } from '../questions/schema';
import {
  archivedAtField,
  archivedFilter,
  changeOfDates,
  changeOfState,
  priorityField,
  priorityFilter,
  referenceSchema,
  sentReferenceSchema,
  statusField,
  statusFilter,
  subpageFilter,
  subpageIdsField,
  linkMatch,
  topicFilter,
  topicIdsField,
} from '../shared/fields';
import { advancedFilter, wordsFilter } from '../shared/conditions';
import type { Complete, Found } from '../shared/selection';

const content = {
  title: z
    .string()
    .trim()
    .min(1)
    .meta({ description: 'The idea in one to four words, as one says it' }),
  description: z.string().meta({
    description: 'What it is, in one or two sentences. Everything longer belongs into its text',
  }),
  topicIds: topicIdsField,
  subpageIds: subpageIdsField,
  status: statusField,
  priority: priorityField,
};
const REFERENCES = 'Addresses outside of HaoStudy, such as articles';

export const conceptSchema = named(
  'Concept',
  z
    .object({
      id: z.string(),
      version: versionField,
      ...content,
      references: z.array(referenceSchema).meta({ description: REFERENCES }),
      documentId: z.string().nullable().meta({
        description:
          'The id of its text; null if there is none. GET /documents/{id} also takes the id of the concept',
      }),
      archivedAt: archivedAtField,
      ...dates,
    })
    .meta({
      description:
        'One piece of knowledge. It exists once: topics, connections, boards and questions refer to it',
    }),
  {
    id: 'cpt_cache_aside',
    version: '412-3f9a1c07',
    title: 'Cache-aside',
    description: 'The application reads from the cache first and fills it on a miss.',
    topicIds: ['top_caching'],
    subpageIds: [],
    status: 'learning',
    priority: 'high',
    references: [{ id: 'ref_01', title: 'Caching patterns', url: 'https://example.com/caching' }],
    documentId: 'doc_cpt_cache_aside',
    archivedAt: null,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type ConceptAnswer = z.output<typeof conceptSchema>;
export const conceptPageSchema = foundPageOf(conceptSchema);

export const conceptQuery = z.strictObject({
  text: wordsFilter,
  topicIds: topicFilter,
  topicMatch: linkMatch('topicIds'),
  subpageId: subpageFilter,
  status: statusFilter,
  priority: priorityFilter,
  document: z.enum(['any', 'with', 'without']).default('any').meta({
    description: 'Whether it has a text',
  }),
  isolated: z.enum(['true']).optional().meta({
    description: 'true: only concepts without any connection',
  }),
  archived: archivedFilter,
  advanced: advancedFilter(CONCEPT_FIELDS),
  sort: z.enum(['modified', 'created', 'title']).default('modified').meta({
    description: 'modified and created: the newest first',
  }),
  ...pageQuery,
});
export type ConceptFilter = z.output<typeof conceptQuery>;

const PARTS = ['document', 'connections', 'boards', 'questions', 'topics'] as const;
export type ConceptPart = (typeof PARTS)[number];
export const conceptParts = z.strictObject(includeQuery(PARTS));

export const conceptDetailSchema = named(
  'ConceptDetail',
  conceptSchema.extend({
    topics: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          isFundamental: z.boolean().meta({
            description: 'Whether the user counts it to what has to be known first in this topic',
          }),
        }),
      )
      .optional(),
    document: documentSchema.nullable().optional().meta({ description: 'Null if there is none' }),
    connections: z.array(connectionSchema).optional(),
    boards: z
      .array(z.object({ id: z.string(), name: z.string() }))
      .optional()
      .meta({ description: 'The boards that show it' }),
    questions: z.array(questionSchema).optional().meta({
      description: 'The questions about it, without their answers',
    }),
  }),
  {
    ...(conceptSchema.meta()?.example as ConceptAnswer),
    topics: [{ id: 'top_caching', name: 'Caching', isFundamental: true }],
    document: null,
    connections: [],
    boards: [{ id: 'brd_reading', name: 'Reading fast' }],
    questions: [],
  },
);
export type ConceptDetail = z.output<typeof conceptDetailSchema>;

const references = z.array(sentReferenceSchema).meta({
  description: `${REFERENCES}. The list is replaced as a whole, so send all of them`,
});

export const newConceptSchema = named(
  'NewConcept',
  z
    .strictObject({ ...content, references })
    .partial()
    .extend({ title: content.title, document: newTextSchema.optional() }),
  {
    title: 'Cache-aside',
    description: 'The application reads from the cache first and fills it on a miss.',
    topicIds: ['top_caching'],
    document: { markdown: '## When to use it\n\nWhen reads are much more frequent than writes.' },
  },
);
export type NewConcept = z.output<typeof newConceptSchema>;

export const conceptChangeSchema = named(
  'ConceptChange',
  z
    .strictObject({ ...content, references, ...changeOfState, ...changeOfDates })
    .partial()
    .meta({
      description:
        'Only what is sent changes. The text is changed at /documents/{id}, connections at /connections',
    }),
  { status: 'solid' },
);
export type ConceptChange = z.output<typeof conceptChangeSchema>;

export const toConcept = ({ version, value }: Found<'concepts'>): ConceptAnswer =>
  ({
    id: value.id,
    version,
    title: value.title,
    description: value.description,
    topicIds: [...value.topicIds],
    subpageIds: [...value.subpageIds],
    status: value.status,
    priority: value.priority,
    references: value.references.map(({ id, title, url }) => ({ id, title, url })),
    documentId: value.documentId,
    archivedAt: value.archivedAt,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  }) satisfies Complete<'concepts', 'datesSetAt'>;
