import { z } from '@hono/zod-openapi';
import { FOUND_TYPES } from '@/contract';
import { searchQuery } from '../../search/schema';
import { search } from '../../search/search';
import { PATHS, urlOf } from '../addresses';
import { fitting, MAX_ANSWER, withShortTexts } from '../size';
import { defineTool } from '../tool';

const { query, titles, archived, offset, limit } = searchQuery.shape;
const ids = (description: string) => z.array(z.string()).max(200).optional().meta({ description });

/** Where something has to be. A search template has the same. */
export const places = {
  topicIds: ids('Only what is filed under one of these topics, and the topics themselves'),
  boardIds: ids(
    'Only what is on one of these boards, and the boards themselves: the concepts of a graph, or the concepts and questions that a drawing leads to',
  ),
  subpageIds: ids(
    'Only what the user has put on one of these pages, and not what is only on a page inside it',
  ),
};

/** The search prepares new texts a few at a time (`server/search/texts.ts`). Otherwise an AI would say that something does not exist. */
export const whatIsMissing = ({ isIncomplete }: { isIncomplete?: true | undefined }) =>
  isIncomplete && {
    isIncomplete:
      'Many texts are new and were not all searched yet. Ask the same again until this is gone, before you say that something is not there',
  };

/** An AI often sends an empty list when it does not want to filter. */
const chosen = <T>(values: T[] | undefined) => (values?.length ? values : undefined);

/** ChatGPT expects this name and form of whatever it looks for knowledge in: a list `results` with id, title and url. */
export const searchTool = defineTool({
  name: 'search',
  title: 'Search',
  description:
    'Finds concepts, questions, topics and boards by their titles, descriptions and the full text of their documents, answers and drawings. Best matches first. Read one of them with fetch and its id. It looks through everything, unless you choose where: what is found then fits all of the filters, and one of the values of each.',
  effect: 'reads',
  input: z.strictObject({
    query,
    types: z.array(z.enum(FOUND_TYPES)).optional().meta({ description: 'Only these kinds' }),
    ...places,
    titles,
    archived,
    offset,
    limit,
  }),
  output: z.looseObject({
    results: z.array(z.looseObject({ id: z.string(), title: z.string(), url: z.string() })),
    total: z.int(),
    next: z.int().nullable(),
  }),
  covers: ['GET /search'],
  async run({ env, origin, space }, { types, topicIds, boardIds, subpageIds, ...request }) {
    const page = await search(env.DB, {
      ...request,
      types: chosen(types),
      topicIds: chosen(topicIds),
      boardIds: chosen(boardIds),
      subpageIds: chosen(subpageIds),
    });
    const { items, total, next } = page;
    const found = withShortTexts(items, 500).map((item) => ({
      ...item,
      url: urlOf({ origin, space }, PATHS[item.type](item.id)),
    }));
    const results = fitting(found, MAX_ANSWER - 300);
    return {
      results,
      total,
      next: results.length < found.length ? request.offset + results.length : next,
      ...whatIsMissing(page),
    };
  },
});
