import { z } from '@hono/zod-openapi';
import { FOUND_TYPES } from '@/contract';
import { searchQuery } from '../../search/schema';
import { search } from '../../search/search';
import { PATHS } from '../addresses';
import { fitting, MAX_ANSWER, withShortTexts } from '../size';
import { defineTool } from '../tool';

const { query, archived, offset, limit } = searchQuery.shape;

/** ChatGPT expects this name and form of whatever it looks for knowledge in: a list `results` with id, title and url. */
export const searchTool = defineTool({
  name: 'search',
  title: 'Search',
  description:
    'Finds concepts, questions, topics and boards by their titles, descriptions and the full text of their documents, answers and drawings. Best matches first. Read one of them with fetch and its id.',
  effect: 'reads',
  input: z.strictObject({
    query,
    types: z.array(z.enum(FOUND_TYPES)).optional().meta({ description: 'Only these kinds' }),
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
  async run({ env, origin }, { types, ...request }) {
    const { items, total, next } = await search(env.DB, {
      ...request,
      types: types?.length ? types : undefined,
      titles: 'yes',
    });
    const found = withShortTexts(items, 500).map((item) => ({
      ...item,
      url: `${origin}${PATHS[item.type](item.id)}`,
    }));
    const results = fitting(found, MAX_ANSWER - 100);
    return {
      results,
      total,
      next: results.length < found.length ? request.offset + results.length : next,
    };
  },
});
