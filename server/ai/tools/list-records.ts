import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import { MOST_DAYS, PRIORITIES, QUESTION_FIELDS, STATUSES } from '@/domain';
import { conceptQuery } from '../../concepts/schema';
import { pageQuery } from '../../http/schemas';
import { questionQuery } from '../../questions/schema';
import { whyNever } from '../../workspaces/spaces';
import { urlOf } from '../addresses';
import { LIST_KINDS, LISTS, type ListKind } from '../lists';
import { fitting, MAX_ANSWER, shortRecord } from '../size';
import { defineTool } from '../tool';
import { whatIsMissing } from './search';

const inApi = { ...conceptQuery.shape, ...questionQuery.shape };
const ids = z.array(z.string()).max(200).optional();
const described = <T extends z.ZodType>(field: T, description = '') => field.meta({ description });
const only = ({ description }: z.ZodType) => described(z.boolean().optional(), description);
/** Without what applies otherwise, because that would also be sent to the kinds that do not have the filter. */
const choice = <T extends z.ZodType>(field: z.ZodDefault<T>) =>
  described(field.unwrap().optional(), field.description);

/** The list reads it, and says what is wrong. */
const inText = ({ description }: z.ZodType) => described(z.string().optional(), description);

const FILTERS = {
  text: inApi.text,
  topicIds: described(ids, 'Only what belongs to one of these topics'),
  topicMatch: choice(inApi.topicMatch),
  conceptIds: described(
    ids,
    'Only questions about one of these concepts, boards that show one of them, or connections that begin or end at one of them',
  ),
  conceptMatch: choice(inApi.conceptMatch),
  subpageId: inApi.subpageId,
  status: described(z.array(z.enum(STATUSES)).optional(), 'One of these'),
  priority: described(z.array(z.enum(PRIORITIES)).optional(), 'One of these'),
  confidence: described(
    z.array(z.int().min(0).max(5)).optional(),
    'How well the user could answer the last time, one of these: 1 blank, 2 weak, 3 partial, 4 good, 5 fluent, 0 not rated yet',
  ),
  needsPractice: only(inApi.needsPractice),
  notReviewedForDays: described(
    z.int().min(0).max(MOST_DAYS).optional(),
    inApi.notReviewedForDays.description,
  ),
  document: choice(inApi.document),
  answer: choice(inApi.answer),
  isolated: only(inApi.isolated),
  updated: inText(inApi.updated),
  created: inText(inApi.created),
  timeZone: inText(inApi.timeZone),
  archived: choice(inApi.archived),
  kindIds: described(
    ids,
    'Only connections of one of these kinds (`kind` connection_kinds has them)',
  ),
  questionId: described(z.string().optional(), 'Needed: the question that they belong to'),
  boardId: described(z.string().optional(), 'Needed: the board that they stand on'),
  of: described(z.string().optional(), 'Needed: the concept or question that is mentioned'),
  advanced: described(
    z.string().optional(),
    `What the other filters cannot say, as JSON: {"combinator":"and","rules":[{"field":"topics","operator":"none","value":["top_1"],"muted":false}]}. A saved view may have one. Fields: ${QUESTION_FIELDS.join(', ')}. An error says what is wrong`,
  ),
  sort: choice(inApi.sort),
};

/** Says before each filter which of these kinds have it, so that an AI does not have to try. */
export const filtersOf = (kinds: readonly ListKind[]) =>
  Object.fromEntries(
    Object.entries(FILTERS).map(([name, field]) => {
      const having = kinds.filter((kind) => LISTS[kind].filters.includes(name));
      return [name, described(field, `For ${having.join(', ')}. ${field.description}`)];
    }),
  ) as typeof FILTERS;

/** What some workspaces never have. An empty list would sound as if the user had not made any yet. */
const NOT_EVERYWHERE: Partial<Record<ListKind, TableName>> = {
  questions: 'questions',
  reviews: 'questionReviews',
  attempts: 'attempts',
  boards: 'boards',
  board_nodes: 'boardNodes',
  board_frames: 'boardFrames',
  connections: 'relationships',
  connection_kinds: 'relationshipTypes',
  subpages: 'subpages',
  views: 'savedViews',
  templates: 'templates',
};

/** Enough to see what there is, when it is much. */
const TITLES = new Set(['id', 'type', 'title', 'name', 'reads', 'archivedAt']);

export const listRecordsTool = defineTool({
  name: 'list_records',
  title: 'Lists',
  description: `Lists everything of one kind, or what fits all of the filters: for example the questions that need practice, the concepts of a topic, or the boards that show a concept. If you look for something by its words, search is better, because it also reads the texts.

The kinds are concepts, questions (for interviews), boards (canvases with concepts, or drawings: see their \`type\`), topics, subpages (where the user has sorted concepts, questions or boards), connections (between two concepts), connection_kinds, templates (what texts start with), views (selections that the user has saved, with their filters and columns), drawings, files, and what belongs to one thing: reviews (each time that he rated an answer) and attempts (what he wrote from memory) of a question, board_nodes (where each concept stands on a board) and board_frames (the titled areas around some of them), and mentions (texts that link to a concept or question).

What to practice: \`kind\` questions with \`needsPractice\` true and \`sort\` practice. What is archived is left out unless you ask for it. Items have no texts; fetch reads one of them completely.`,
  effect: 'reads',
  input: z.strictObject({
    kind: described(z.enum(LIST_KINDS), 'What to list. The description of the tool explains each'),
    ...filtersOf(LIST_KINDS),
    onlyTitles: described(
      z.boolean().optional(),
      'true: only ids and titles, for an overview of up to 200 at once',
    ),
    limit: pageQuery.limit,
    offset: pageQuery.offset,
  }),
  covers: [
    'GET /concepts',
    'GET /questions',
    'GET /questions/{id}/reviews',
    'GET /questions/{id}/attempts',
    'GET /boards',
    'GET /topics',
    'GET /subpages',
    'GET /connections',
    'GET /connection-kinds',
    'GET /templates',
    'GET /views',
    'GET /drawings',
    'GET /files',
    'GET /mentions',
  ],
  async run({ env, origin, space }, { kind, onlyTitles, ...filter }) {
    const table = NOT_EVERYWHERE[kind];
    const why = table && whyNever(space, table);
    if (why) return { items: [], total: 0, next: null, note: why };
    const page = await LISTS[kind].find(env.DB, filter);
    const { items, total, next } = page;
    const all = items.map((item) => {
      const { url, ...fields } = item as { url?: string };
      if (onlyTitles) {
        const titles = Object.entries(fields).filter(([name, value]) => TITLES.has(name) && value);
        return Object.fromEntries(titles);
      }
      return { ...shortRecord(fields), ...(url && { url: urlOf({ origin, space }, url) }) };
    });
    const kept = fitting(all, MAX_ANSWER - 300);
    return {
      items: kept,
      total,
      next: kept.length < all.length ? filter.offset + kept.length : next,
      ...whatIsMissing(page),
    };
  },
});
