import { z } from '@hono/zod-openapi';
import { ANY_DATE, NO_CONDITIONS, type DateFilter } from '@/domain';
import { listBoards, getBoard } from '../boards/boards';
import { boardQuery } from '../boards/schema';
import { listConcepts } from '../concepts/concepts';
import { conceptQuery } from '../concepts/schema';
import { listConnections } from '../connections/connections';
import { listKinds } from '../connections/kinds';
import { connectionQuery } from '../connections/schema';
import { listDrawings } from '../drawings/drawings';
import { listFiles } from '../files/attachments';
import { ApiError } from '../http/errors';
import { pageQuery } from '../http/schemas';
import { findMentions } from '../mentions/mentions';
import { mentionQuery } from '../mentions/schema';
import { listQuestions } from '../questions/questions';
import { listAttempts, listReviews } from '../questions/reviews';
import { questionQuery } from '../questions/schema';
import { jsonText } from '../shared/conditions';
import { dateFilterFrom, FORM_OF_DATES, textOfDates } from '../shared/dates';
import { toPage, type Page } from '../shared/pages';
import { listSubpages } from '../subpages/subpages';
import { listTemplates } from '../templates/templates';
import { listTopics } from '../topics/topics';
import type { ViewAnswer } from '../views/schema';
import { listViews } from '../views/views';
import { PATHS } from './addresses';
import { describeIssues } from '../http/issues';

/** What an AI gives: lists instead of texts with commas, and true instead of "true". */
export type Filter = Readonly<Record<string, unknown>>;

export interface List {
  /** The names of the filters that it understands. */
  filters: readonly string[];
  find: (db: D1Database, filter: Filter) => Promise<Page<object>>;
}

/** Nothing, an empty list and false all mean "do not filter". Some AIs send every input that a tool has. */
const isSet = (value: unknown): boolean =>
  value !== undefined &&
  value !== '' &&
  value !== false &&
  !(Array.isArray(value) && value.length === 0);

/** A list as the API has it, with its own rules for the filters. `pathOf` is where the user finds an item. */
function list<S extends z.ZodObject, T extends object>(
  query: S,
  find: (db: D1Database, filter: z.output<S>) => Promise<Page<T>>,
  pathOf?: (item: T) => string,
): List {
  const filters = Object.keys(query.shape);
  return {
    filters,
    async find(db, given) {
      const wanted = Object.entries(given).filter(([, value]) => isSet(value));
      const unknown = wanted.flatMap(([name]) => (filters.includes(name) ? [] : [name]));
      if (unknown.length > 0) {
        throw new ApiError(
          'bad_request',
          `${unknown.join(', ')}: not for this \`kind\`. It has these filters: ${filters.join(', ')}`,
        );
      }
      const filter = query.safeParse(
        Object.fromEntries(wanted.map(([name, value]) => [name, String(value)])),
      );
      if (!filter.success) throw new ApiError('bad_request', describeIssues(filter.error));
      const page = await find(db, filter.data);
      return {
        ...page,
        items: page.items.map((item) => ({ ...item, ...(pathOf && { url: pathOf(item) }) })),
      };
    },
  };
}

const page = z.strictObject(pageQuery);
const ofQuestion = page.extend({ questionId: z.string({ error: 'is needed for this `kind`' }) });
const ofBoard = page.extend({ boardId: z.string({ error: 'is needed for this `kind`' }) });

/** Everything that there is, by the `kind` that an AI asks for. */
export const LISTS = {
  concepts: list(conceptQuery, listConcepts, ({ id }) => PATHS.concept(id)),
  questions: list(questionQuery, listQuestions, ({ id }) => PATHS.question(id)),
  boards: list(boardQuery, listBoards, ({ id }) => PATHS.board(id)),
  topics: list(page, listTopics, ({ id }) => PATHS.topic(id)),
  subpages: list(page, listSubpages, ({ of, id }) => PATHS.subpage(of, id)),
  connections: list(connectionQuery, listConnections),
  connection_kinds: list(page, listKinds, ({ id }) => PATHS.kind(id)),
  board_nodes: list(ofBoard, async (db, { boardId, offset, limit }) => {
    const { nodes = [] } = await getBoard(db, boardId, ['nodes']);
    return toPage(nodes.slice(offset, offset + limit), nodes.length, offset);
  }),
  board_frames: list(ofBoard, async (db, { boardId, offset, limit }) => {
    const { frames = [] } = await getBoard(db, boardId, ['frames']);
    return toPage(frames.slice(offset, offset + limit), frames.length, offset);
  }),
  reviews: list(ofQuestion, (db, { questionId, ...rest }) => listReviews(db, questionId, rest)),
  attempts: list(
    ofQuestion,
    (db, { questionId, ...rest }) => listAttempts(db, questionId, rest),
    ({ questionId, id }) => PATHS.attempt(questionId, id),
  ),
  mentions: list(mentionQuery, findMentions, ({ type, id }) => PATHS[type](id)),
  views: list(page, listViews, PATHS.view),
  templates: list(page, listTemplates, ({ id }) => PATHS.template(id)),
  drawings: list(page, listDrawings),
  files: list(page, listFiles, ({ id }) => PATHS.file(id)),
} satisfies Record<string, List>;

export type ListKind = keyof typeof LISTS;
export const LIST_KINDS = Object.keys(LISTS) as [ListKind, ...ListKind[]];

/** What a saved view shows, as the filters of `LISTS`. The app has other names for some of them. */
export function filterOf({
  filter,
  subpageIds,
}: Pick<ViewAnswer, 'filter' | 'subpageIds'>): Filter {
  const {
    statuses,
    priorities,
    confidences,
    connections,
    updated,
    created,
    archived,
    advanced,
    ...same
  } = filter;
  const all = {
    ...same,
    status: statuses,
    priority: priorities,
    confidence: confidences,
    isolated: connections === 'isolated',
    updated: textOfDates(updated),
    created: textOfDates(created),
    archived: archived ? 'yes' : undefined,
    advanced: advanced.rules.length > 0 ? JSON.stringify(advanced) : undefined,
    subpageId: subpageIds[0],
  };
  return Object.fromEntries(
    Object.entries(all).filter(([, value]) => isSet(value) && value !== null && value !== 'any'),
  );
}

/** The other way round: the filters of `LISTS` as the app keeps them in a view. Undefined if there are none. */
export function viewFilterOf({
  status: statuses,
  priority: priorities,
  confidence: confidences,
  notReviewedForDays,
  isolated,
  updated,
  created,
  archived,
  advanced,
  ...same
}: Filter): Filter | undefined {
  const filter = {
    ...same,
    statuses,
    priorities,
    confidences,
    notReviewedForDays: notReviewedForDays === 0 ? null : notReviewedForDays,
    connections: isolated === undefined ? undefined : isolated ? 'isolated' : 'any',
    updated: datesFrom('updated', updated),
    created: datesFrom('created', created),
    archived: archived === undefined ? undefined : archived === 'yes',
    advanced: advanced === '' ? NO_CONDITIONS : advanced && fromJson(advanced),
  };
  const given = Object.entries(filter).filter(([, value]) => value !== undefined);
  return given.length > 0 ? Object.fromEntries(given) : undefined;
}

function datesFrom(name: string, text: unknown): DateFilter | undefined {
  if (text === undefined) return undefined;
  if (text === '' || text === '0') return ANY_DATE;
  const filter = dateFilterFrom(String(text));
  if (!filter) throw new ApiError('bad_request', `body.${name}: ${FORM_OF_DATES}`);
  return filter;
}

function fromJson(text: unknown): unknown {
  const { success, data } = jsonText.safeParse(text);
  if (!success) throw new ApiError('bad_request', 'body.advanced: has to be JSON');
  return data;
}
