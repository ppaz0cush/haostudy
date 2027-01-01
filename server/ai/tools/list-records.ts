import { z } from '@hono/zod-openapi';
import type { TableName } from '@/contract';
import { conceptFilters } from '../../concepts/schema';
import { pageQuery } from '../../http/schemas';
import { whyNever } from '../../workspaces/spaces';
import { urlOf } from '../addresses';
import { LIST_KINDS, LISTS, type ListKind } from '../lists';
import { fitting, MAX_ANSWER, shortRecord } from '../size';
import { defineTool } from '../tool';
import { whatIsMissing } from './search';

const ids = z.array(z.string()).max(200).optional();
const described = <T extends z.ZodType>(field: T, description = '') => field.meta({ description });

const FILTERS = {
  ...conceptFilters,
  // Without what applies otherwise, because that would also be sent to the kinds that do not have the filter.
  sort: conceptFilters.sort.unwrap().optional().meta({
    description: conceptFilters.sort.description,
  }),
  timeZone: z.string().optional().meta({ description: conceptFilters.timeZone.description }),
  folderId: described(z.string().optional(), 'Only those of this folder'),
  conceptIds: described(ids, 'Only lines that begin or end at one of these concepts'),
  kindIds: described(ids, 'Only lines of one of these kinds (`kind` line_kinds has them)'),
  conceptId: described(z.string().optional(), 'Needed: the concept that they belong to'),
  of: described(z.string().optional(), 'Needed: the concept that the others lead to'),
};

/** Says before each filter which kinds have it, so that an AI does not have to try. Most belong to concepts, which goes without saying. */
const withKinds = Object.fromEntries(
  Object.entries(FILTERS).map(([name, field]) => {
    const having = LIST_KINDS.filter((kind) => LISTS[kind].filters.includes(name));
    const isUsual = having.length === 1 && having[0] === 'concepts';
    return [
      name,
      isUsual ? field : described(field, `For ${having.join(', ')}. ${field.description}`),
    ];
  }),
) as typeof FILTERS;

/** What some workspaces never have. An empty list would sound as if there was nothing yet. */
const NOT_EVERYWHERE: Partial<Record<ListKind, TableName>> = { results: 'practiceResults' };

/** Enough to see what there is, when it is much. */
const TITLES = new Set(['id', 'type', 'title', 'name', 'reads', 'parentId']);

export const listRecordsTool = defineTool({
  name: 'list_records',
  title: 'Lists',
  description: `Lists everything of one kind, or what fits all of the filters: for example the questions about a topic, what a table view shows, or the lines of a concept. If you look for something by its words, search is better, because it also reads the pages.

The kinds are concepts (also questions, wikis and templates: see \`type\`), topics (in the order of their tree), fields (with their choices; the first has the types), folders (with the names of their table views), table_views (with filter and columns), lines (between two concepts), line_kinds, drawings, files, and what belongs to one concept: results (each time that he has practiced it) and mentions (the pages that lead to it, with the blocks).

What to practice: \`kind\` concepts with \`due\` true and \`sort\` practice, and \`type\` ["question"] if he only wants questions. \`total\` says how many it are. What a table view shows: \`tableViewId\`. Nearly all filters are for concepts, and those without a \`kind\` in their description only for them. Items have no texts; fetch reads one of them completely.`,
  effect: 'reads',
  input: z.strictObject({
    kind: described(z.enum(LIST_KINDS), 'What to list. The description of the tool explains each'),
    ...withKinds,
    onlyTitles: described(
      z.boolean().optional(),
      'true: only ids and names, for an overview of up to 200 at once',
    ),
    limit: pageQuery.limit,
    offset: pageQuery.offset,
  }),
  covers: [
    'GET /concepts',
    'GET /concepts/{id}/results',
    'GET /topics',
    'GET /fields',
    'GET /folders',
    'GET /table-views',
    'GET /lines',
    'GET /line-kinds',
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
