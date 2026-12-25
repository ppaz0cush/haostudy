import { z } from '@hono/zod-openapi';
import { queryWords } from '@/domain';
import { listOf, named, pageOf, pageQuery } from '../http/schemas';

/** Every word is looked for in every text, one after the other. */
const MOST_WORDS = 10;

export const FOUND_TYPES = ['concept', 'question', 'topic', 'board'] as const;

export const searchQuery = z.strictObject({
  query: z
    .string()
    .max(200)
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
  archived: z.enum(['no', 'yes', 'any']).default('any').meta({
    description:
      'Whether archived concepts and questions are found. By default they are, so that you do not create something twice',
  }),
  ...pageQuery,
  limit: pageQuery.limit.unwrap().max(50).default(20).meta({
    description: 'How many to return at most',
  }),
});
export type SearchRequest = z.output<typeof searchQuery>;

export const foundSchema = named(
  'SearchResult',
  z.object({
    type: z.enum(FOUND_TYPES),
    id: z.string(),
    title: z.string().meta({ description: 'The title, or the name of a topic or board' }),
    description: z
      .string()
      .meta({ description: 'The short description, or the note of a question' }),
    archivedAt: z.string().nullable(),
    excerpt: z.string().nullable().meta({
      description:
        'The part of the text or of its drawings where the first of the words is. Null if they are only in the title or description',
    }),
  }),
  {
    type: 'concept',
    id: 'cpt_cache_aside',
    title: 'Cache-aside',
    description: 'The application fills the cache itself',
    archivedAt: null,
    excerpt: '…so that the invalidation of the cache happens after the transaction…',
  },
);
export type SearchResult = z.output<typeof foundSchema>;
export const foundPageSchema = pageOf(foundSchema);
