import { z } from '@hono/zod-openapi';
import { conceptFilters } from '../concepts/schema';
import { listConcepts } from '../concepts/concepts';
import { listDrawings } from '../drawings/drawings';
import { listFields } from '../fields/fields';
import { listFiles } from '../files/attachments';
import { listFolders } from '../folders/folders';
import { ApiError } from '../http/errors';
import { describeIssues } from '../http/issues';
import { pageQuery } from '../http/schemas';
import { listLineKinds } from '../lines/kinds';
import { listLines } from '../lines/lines';
import { findMentions } from '../mentions/mentions';
import { listResults } from '../practice/results';
import type { Page } from '../shared/pages';
import { listTableViews } from '../table-views/table-views';
import { listTopics } from '../topics/topics';
import { PATHS } from './addresses';

type Filter = Readonly<Record<string, unknown>>;

interface List {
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

/** A list with the filters that it takes. `pathOf` is where the user finds an item. */
function list<S extends z.ZodObject, T extends object>(
  input: S,
  find: (db: D1Database, filter: z.output<S>) => Promise<Page<T>>,
  pathOf?: (item: T) => string,
): List {
  const filters = Object.keys(input.shape);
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
      const filter = input.safeParse(Object.fromEntries(wanted));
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
const ids = z.array(z.string()).max(200).optional();
const needed = z.string({ error: 'is needed for this `kind`' });

/** Everything that there is, by the `kind` that an AI asks for. */
export const LISTS = {
  concepts: list(page.extend(conceptFilters), listConcepts, ({ id }) => PATHS.concept(id)),
  topics: list(page, listTopics, () => PATHS.topic()),
  fields: list(page, listFields, () => PATHS.field()),
  folders: list(page, listFolders, ({ id }) => PATHS.folder(id)),
  table_views: list(
    page.extend({ folderId: z.string().optional() }),
    listTableViews,
    PATHS.tableView,
  ),
  lines: list(page.extend({ conceptIds: ids, kindIds: ids }), listLines),
  line_kinds: list(page, listLineKinds, () => PATHS.lineKind()),
  results: list(page.extend({ conceptId: needed }), (db, { conceptId, ...rest }) =>
    listResults(db, conceptId, rest),
  ),
  mentions: list(page.extend({ of: needed }), findMentions, ({ id }) => PATHS.concept(id)),
  drawings: list(page, listDrawings),
  files: list(page, listFiles, ({ id }) => PATHS.file(id)),
} satisfies Record<string, List>;

export type ListKind = keyof typeof LISTS;
export const LIST_KINDS = Object.keys(LISTS) as [ListKind, ...ListKind[]];
