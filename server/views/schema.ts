import { z } from '@hono/zod-openapi';
import {
  ANY_DATE,
  CONCEPT_FIELDS,
  DISPLAYS,
  LINK_MATCHES,
  MOST_DAYS,
  NO_CONDITIONS,
  PRIORITIES,
  QUESTION_FIELDS,
  shownColumns,
  sortableColumns,
  STATUSES,
  SUBPAGE_SCOPES,
  TABLES,
  type SubpageScope,
} from '@/domain';
import { dates, named, pageOf, versionField } from '../http/schemas';
import { conditionsFor } from '../shared/conditions';
import type { Complete, Found } from '../shared/selection';

const ids = z.array(z.string());
const day = z.iso.date().nullable();
const datesOf = (what: string) =>
  z
    .discriminatedUnion('type', [
      z.strictObject({ type: z.literal('any') }),
      z.strictObject({ type: z.literal('last'), days: z.int().min(1).max(MOST_DAYS) }),
      z.strictObject({ type: z.literal('between'), from: day, to: day }),
    ])
    .meta({
      description: `When it was ${what}. any: no matter when. last: within the last days, of which today is the last, whenever the user looks. between: from one day to another, both included; null leaves an end open. The days are those of the user, so GET /concepts and the others need \`timeZone\` to find the same`,
    });
const filterFields = z.strictObject({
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
  priorities: z.array(z.enum(PRIORITIES)).optional(),
  confidences: z.array(z.int().min(0).max(5)).optional().meta({
    description: 'Only for questions. 0 stands for "not rated"',
  }),
  notReviewedForDays: z.int().min(1).max(MOST_DAYS).nullable().optional().meta({
    description: 'Only for questions. Those never reviewed are included. Null: no matter when',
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
  updated: datesOf('edited last'),
  created: datesOf('created'),
  archived: z.boolean().optional().meta({
    description: 'Not for boards. true: only what is archived, false: only what is not',
  }),
  advanced: conditionsFor([...new Set([...QUESTION_FIELDS, ...CONCEPT_FIELDS])]).meta({
    description:
      'Conditions that apply in addition. Send them as they are, as JSON, in the parameter `advanced` of GET /concepts, GET /questions or GET /boards',
  }),
});
const SHOWN =
  'What the table shows. An empty list means "all". GET /concepts, GET /questions and GET /boards have the same filters, with the names status, priority, confidence and isolated for statuses, priorities, confidences and connections';

const filterChange = named('ViewFilter', filterFields.partial().meta({ description: SHOWN }), {
  topicIds: ['top_caching'],
  confidences: [0, 1, 2, 3],
});

const forEach = (namesOf: (scope: SubpageScope) => readonly string[]) =>
  SUBPAGE_SCOPES.map((scope) => `${scope}: ${namesOf(scope).join(', ')}`).join('; ');

const table = {
  display: z.enum(DISPLAYS).meta({
    description:
      'table: rows. board: cards in a column for each value of groupBy; without groupBy, for each status, or for each priority of boards',
  }),
  columns: z.array(z.string()).meta({
    description: `The columns from left to right. The first one of these is always there. For ${forEach((scope) => TABLES[scope].columns)}`,
  }),
  sorting: z.array(z.strictObject({ column: z.string(), descending: z.boolean() })).meta({
    description: `By what the rows are sorted, the most important first. Possible for ${forEach(sortableColumns)}`,
  }),
  groupBy: z
    .string()
    .nullable()
    .meta({
      description: `What the rows are grouped by, or null. Possible for ${forEach((scope) => TABLES[scope].groupings)}`,
    }),
  order: z.number().meta({
    description: 'The place among the tabs, lowest first. Can be a decimal',
  }),
};
const name = z.string().trim().min(1).meta({ description: 'What the tab says, such as "Weak"' });
const of = z.enum(SUBPAGE_SCOPES).meta({
  description: 'What it shows, and so whether it is a tab in Knowledge, Questions or Boards',
});

const EXAMPLE = {
  name: 'Caching, still weak',
  of: 'questions' as const,
  display: 'table' as const,
  columns: ['title', 'topics', 'confidence', 'reviewed'],
  sorting: [{ column: 'confidence', descending: false }],
  groupBy: null,
};

export const viewSchema = named(
  'View',
  z
    .object({
      id: z.string(),
      version: versionField,
      name,
      of,
      subpageIds: ids.meta({
        description:
          'The subpages that have it as a tab, for what is on them. Empty: it is about everything',
      }),
      filter: filterFields.meta({ description: SHOWN }),
      ...table,
      ...dates,
    })
    .meta({ description: 'A selection of concepts, questions or boards that the user has saved' }),
  {
    ...EXAMPLE,
    id: 'viw_weak',
    version: '412-3f9a1c07',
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
      updated: { type: 'any' },
      created: { type: 'last', days: 30 },
      archived: false,
      advanced: {
        combinator: 'and',
        rules: [{ field: 'topics', operator: 'none', value: ['top_spring'], muted: false }],
      },
    },
    order: 1,
    createdAt: '2026-12-01T09:30:00.000Z',
    updatedAt: '2026-12-20T17:05:12.000Z',
  },
);
export type ViewAnswer = z.output<typeof viewSchema>;
export const viewPageSchema = pageOf(viewSchema);

const changeable = {
  ...table,
  filter: filterChange.meta({ description: 'Only the filters that are sent are set' }),
};

export const newViewSchema = named(
  'NewView',
  z
    .strictObject(changeable)
    .partial()
    .extend({
      name,
      of,
      subpageId: z.string().optional().meta({
        description: 'The subpage that gets it as a tab. Without it: the main page',
      }),
    }),
  { ...EXAMPLE, filter: { topicIds: ['top_caching'], confidences: [0, 1, 2, 3] } },
);
export type NewView = z.output<typeof newViewSchema>;

export const viewChangeSchema = named(
  'ViewChange',
  z
    .strictObject({ name, ...changeable })
    .partial()
    .meta({ description: 'Only what is sent changes' }),
  { filter: { notReviewedForDays: 30 } },
);
export type ViewChange = z.output<typeof viewChangeSchema>;

export const toView = ({ version, value }: Found<'savedViews'>): ViewAnswer => {
  const { id, scope, subpageIds, filter, layout, order, createdAt, updatedAt } = value;
  return {
    id,
    version,
    name: value.name,
    of: scope,
    subpageIds: [...subpageIds],
    // What an earlier version has saved lacks these.
    filter: {
      ...filter,
      updated: filter.updated ?? ANY_DATE,
      created: filter.created ?? ANY_DATE,
      advanced: filter.advanced ?? NO_CONDITIONS,
    },
    // A view that was saved after going back to the version before has none.
    display: layout.display ?? 'table',
    columns: shownColumns(scope, layout),
    sorting: layout.sorting.map(({ id: column, desc: descending }) => ({ column, descending })),
    groupBy: layout.groupBy,
    order,
    createdAt,
    updatedAt,
  } satisfies Complete<'savedViews', 'scope' | 'layout'>;
};
