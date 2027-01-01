import { z } from '@hono/zod-openapi';
import { FOUND_TYPES, LONGEST_QUERY, MOST_WORDS } from '@/contract';
import { queryWords } from '@/domain';
import { foundPageOf, listOf, named, pageQuery } from '../http/schemas';

export const searchQuery = z.strictObject({
  query: z
    .string()
    .max(LONGEST_QUERY)
    .refine((text) => queryWords(text).length > 0, 'needs at least one word')
    .refine(
      (text) => queryWords(text).length <= MOST_WORDS,
      `can have ${MOST_WORDS} words at most. Use the few that matter`,
    )
    .meta({
      description:
        'Some words. All of them have to occur, in any order, also as a part of a longer word. Capital letters and accents do not matter: "dong bo" finds "Đồng bộ". Typing errors do matter, and nothing is translated, so try other words before you decide that something is missing',
      example: 'cache invalidation',
    }),
  types: listOf(z.enum(FOUND_TYPES), 'What to look for'),
  topicIds: listOf(
    z.string(),
    'Only what is about these topics or those below them, and these topics themselves',
  ),
  titles: z.enum(['yes', 'no', 'only']).default('yes').meta({
    description:
      '"only" finds what has all of the words in its title and its other names. "no" leaves that out, for somebody who knows the titles already',
  }),
  partial: z.enum(['yes', 'no']).optional().meta({
    description: '"no" finds nothing while `isIncomplete`, which is faster if you ask again anyway',
  }),
  ...pageQuery,
  limit: pageQuery.limit.unwrap().max(50).default(20).meta({
    description: 'How many to return at most',
  }),
});
export type SearchRequest = z.output<typeof searchQuery>;

const foundSchema = named(
  'SearchResult',
  z.object({
    type: z.enum(FOUND_TYPES),
    id: z.string(),
    title: z.string().meta({ description: 'The name of the concept or topic' }),
    otherNames: z.array(z.string()).meta({
      description: 'What the concept is called as well. It is found by each of them',
    }),
    missed: z.string().meta({
      description: 'What the user did not remember when he practiced it. Empty for most',
    }),
    foundIn: z.enum(['title', 'missed', 'text', 'drawing']).meta({
      description:
        'Where the words are: in the title if that or another name has all of them, otherwise where most of the others are',
    }),
    excerpt: z.string().nullable().meta({
      description:
        'The part of the text or of its drawings with the most of the words, first of all those that the title does not have. Null if they are only in the title, or in what he has missed',
    }),
    blockId: z.string().nullable().meta({
      description:
        'The block of the text that the excerpt is from, or that shows the drawing. `/concepts/<id>#<blockId>` in the app leads there',
    }),
    noteOn: z.string().nullable().meta({
      description: 'The words that the note is on, if the excerpt is from a note in the text',
    }),
    drawing: z.object({ id: z.string(), format: z.string() }).nullable().meta({
      description: 'The drawing that the excerpt is from: a graph, a mindmap or one of Excalidraw',
    }),
  }),
  {
    type: 'concept',
    id: 'cpt_cache_aside',
    title: 'Cache-aside',
    otherNames: [],
    missed: '',
    foundIn: 'text',
    excerpt: '…so that the invalidation of the cache happens after the transaction…',
    blockId: 'b_4f1c',
    noteOn: null,
    drawing: null,
  },
);
export const foundPageSchema = foundPageOf(foundSchema);
