import { z } from '@hono/zod-openapi';
import { forgottenSince, PRIORITIES, resultOf, RESULTS, STATUSES } from '@/domain';
import { documentSchema, newTextSchema } from '../documents/schema';
import { nameOfChoice } from '../fields/names';
import { toValues, valuesAnswer, valuesField } from '../fields/values';
import {
  dates,
  explaining,
  foundPageOf,
  idList,
  includeQuery,
  listOf,
  named,
  pageQuery,
  versionField,
} from '../http/schemas';
import { lineSchema } from '../lines/schema';
import { jsonText } from '../shared/json-text';
import { timeZoneField } from '../shared/dates';
import type { Complete, Found } from '../shared/selection';
import { filterFields, type GivenFilter, type KnownToPrograms } from '../table-views/filter';
import { placeSchema } from '../uses/appears';

const priority = z.enum(PRIORITIES).meta({ description: 'How important it is to the user' });

/** What programs can set. */
const content = {
  title: z.string().trim().min(1).meta({
    description:
      'The name, as one says it: "Consumer group". For a question, the question itself. It can have several lines: lists show the first one',
  }),
  otherNames: z.array(z.string().trim().min(1)).meta({
    description:
      'What it is called as well, such as "K8s" for "Kubernetes". It is found by each of them, and no other concept is called like that. Each is one line. The list is replaced as a whole',
  }),
  type: z.string().meta({
    description:
      'What it is, by name or id: idea, question, wiki, template, or a type of the user. Exactly one, and it can be changed at any time. GET /fields lists them as the choices of "fld_type"',
  }),
  topicIds: idList.meta({
    description:
      'The topics it is about, only the nearest ones: "Spring" and not "Java" as well, which is above it. The list is replaced as a whole, so send all of them',
  }),
  priority,
  fields: valuesField,
};

const ONLY_HE_RATES =
  'Nobody but the user sets the status, because it says how good he finds the page. Say what is missing there, or that it looks complete, and let him change it in the app, in the table or on the page of the concept';

/** What only the user fills in, and why. */
export const ONLY_HIS: Readonly<Record<string, string>> = {
  status: ONLY_HE_RATES,
  missed:
    'Only the user writes what he has missed, in the app, when he practices. Tell him what you have noticed',
};

/** The same, and what follows from something else, for whoever tries. */
const REFUSED = explaining({
  ...ONLY_HIS,
  description:
    'A concept has no description. Begin its page with one or two sentences that say what it is',
  lastResult: 'It follows from practice: POST /concepts/{id}/results',
  practicedAt: 'It follows from practice: POST /concepts/{id}/results',
});

export const conceptSchema = named(
  'Concept',
  z
    .object({
      id: z.string(),
      version: versionField,
      title: content.title,
      otherNames: z.array(z.string()).meta({ description: content.otherNames.description! }),
      type: z.string().nullable().meta({ description: 'The name of its type. Null: it has none' }),
      typeId: z.string().nullable(),
      topicIds: content.topicIds,
      status: z.enum(STATUSES).meta({
        description:
          'How good its page is, as the user sees it: new (almost empty), editing (not enough yet), learning (enough to practice), solid (perfect). Only he sets it',
      }),
      priority,
      fields: valuesAnswer,
      documentId: z.string().nullable().meta({
        description:
          'The id of the text of its page; null if there is none. GET /documents/{id} also takes the id of the concept',
      }),
      result: z.enum(RESULTS).optional().meta({
        description:
          'How well he knew it the last time that he practiced it: no, partly, good. never: not practiced, or more than 3 months ago. Only in Tech, as the next three',
      }),
      practicedAt: z.iso.datetime().nullable().optional(),
      practiceCount: z.int().optional().meta({ description: 'How often he has practiced it' }),
      missed: z.string().optional().meta({
        description: 'His own quick note: what he did not remember. Often a weak point',
      }),
      ...dates,
    })
    .meta({
      description:
        'One thing to learn, practice or keep: an idea, a question for an interview, a wiki. It has a name, a page with text and drawings, topics and fields. It exists once, and lines, links and drawings lead to it',
    }),
  {
    id: 'cpt_cache_aside',
    version: '412-3f9a1c07',
    title: 'Cache-aside',
    otherNames: ['Lazy loading'],
    type: 'idea',
    typeId: 'cho_idea',
    topicIds: ['top_caching'],
    status: 'learning',
    priority: 'high',
    fields: [{ field: 'fld_difficulty', name: 'Difficulty', value: ['easy'] }],
    documentId: 'doc_cpt_cache_aside',
    result: 'partly',
    practicedAt: '2026-12-20T17:05:12.000Z',
    practiceCount: 3,
    missed: 'who deletes the old value',
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type ConceptAnswer = z.output<typeof conceptSchema>;
export const conceptPageSchema = foundPageOf(conceptSchema);

/** What is not about a single property. */
const selection = {
  tableViewId: z.string().optional().meta({
    description:
      'Only what this table view shows, because of its own filter. Other filters apply in addition',
  }),
  due: z.boolean().optional().meta({
    description:
      'true: only what it is time to practice: never practiced, or not known since yesterday, partly since 3 days, good since a week. Only in Tech',
  }),
  timeZone: timeZoneField,
  sort: z.enum(['modified', 'created', 'title', 'practice']).default('modified').meta({
    description:
      'modified, created: the newest first. practice: the weakest topics first, and in them the weakest concepts, as he practices before an interview',
  }),
};

export const conceptFilters = { ...selection, ...z.object(filterFields).partial().shape };
export type ConceptFilter = GivenFilter & {
  [K in keyof typeof selection]?: z.output<(typeof selection)[K]> | undefined;
} & { limit: number; offset: number };

const { topicIds, type, status, priority: priorities, result } = filterFields;
const described = ({ description = '' }: z.ZodType) => description;

/** The same as parameters of an address. */
export const conceptQuery = z.strictObject({
  ...conceptFilters,
  due: z
    .stringbool({ truthy: ['true'], falsy: ['false'] })
    .optional()
    .meta({ description: described(selection.due) }),
  topicIds: listOf(z.string(), described(topicIds)),
  type: listOf(z.string(), described(type)),
  status: listOf(z.enum(STATUSES), described(status)),
  priority: listOf(z.enum(PRIORITIES), described(priorities)),
  result: listOf(z.enum(RESULTS), described(result)),
  where: jsonText
    .pipe(filterFields.where)
    .optional()
    .openapi({
      description: `${described(filterFields.where)}. As JSON: [{"field":"Difficulty","operator":"any","value":["hard"]}]`,
    }),
  ...pageQuery,
});

const PARTS = ['document', 'lines', 'appearsIn', 'topics'] as const;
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
          above: z.array(z.string()).meta({
            description: 'The names of the topics above it, the nearest first',
          }),
        }),
      )
      .optional(),
    document: documentSchema.nullable().optional().meta({ description: 'Null if there is none' }),
    lines: z.array(lineSchema).optional(),
    appearsIn: z.array(placeSchema).optional().meta({
      description: 'The pages of other concepts that lead to it, with a link or in a drawing',
    }),
  }),
  {
    ...(conceptSchema.meta()?.example as ConceptAnswer),
    topics: [{ id: 'top_caching', name: 'Caching', above: ['System design'] }],
    document: null,
    lines: [],
    appearsIn: [{ id: 'cpt_reading', title: 'Reading fast', as: 'graph', drawingId: 'drw_01' }],
  },
);
export type ConceptDetail = z.output<typeof conceptDetailSchema>;

const givenDate = z.iso.datetime({ offset: true });
const changeOfDates = {
  createdAt: givenDate.meta({
    description:
      'Only to correct when it was really made, for example for older notes. Not in the future',
  }),
  updatedAt: givenDate.meta({
    description: 'Only to correct when it was changed last. Every other change sets it to now',
  }),
};

export const newConceptSchema = named(
  'NewConcept',
  z
    .strictObject(content, REFUSED)
    .partial()
    .extend({ title: content.title, document: newTextSchema.optional() }),
  {
    title: 'Cache-aside',
    topicIds: ['top_caching'],
    document: {
      markdown:
        'The application reads from the cache first and fills it on a miss.\n\n## When to use it\n\nWhen reads are much more frequent than writes.',
    },
  },
);
export type NewConcept = z.output<typeof newConceptSchema>;

export const conceptChangeSchema = named(
  'ConceptChange',
  z
    .strictObject({ ...content, ...changeOfDates }, REFUSED)
    .partial()
    .meta({
      description:
        'Only what is sent changes. The text of the page is changed at /documents/{id}. Only the user changes the status and lines',
    }),
  { priority: 'high' },
);
export type ConceptChange = z.output<typeof conceptChangeSchema>;

export { REFUSED as REFUSED_FIELDS };

export const toConcept = (
  { version, value }: Found<'concepts'>,
  known: Omit<KnownToPrograms, 'topics'>,
): ConceptAnswer => {
  const itsType = known.choices.get(value.typeId ?? '');
  return {
    id: value.id,
    version,
    title: value.title,
    otherNames: [...value.otherNames],
    type: itsType ? nameOfChoice(known, itsType) : null,
    typeId: itsType?.id ?? null,
    topicIds: [...value.topicIds],
    status: value.status,
    priority: value.priority,
    fields: toValues(value, known),
    documentId: value.documentId,
    ...(known.isPracticed && {
      result: resultOf(value, forgottenSince(Date.now())),
      practicedAt: value.practicedAt,
      practiceCount: value.practiceCount,
      missed: value.missed,
    }),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  } satisfies Complete<
    'concepts',
    'datesSetAt' | 'values' | 'lastResult' | 'practicedAt' | 'practiceCount' | 'missed'
  >;
};
