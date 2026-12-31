import { FOUND_TYPES, LONGEST_QUERY, MOST_WORDS, type FoundPage } from '@/contract';
import { queryWords, type SearchFilter } from '@/domain';
import { getGateway, persistence, useSaveStatus } from './persistence';

/** Far more than the texts of many years need. It only keeps a mistake from asking forever. */
const MOST_REQUESTS = 1000;

export type { FoundItem, FoundPage } from '@/contract';

const typesWithTexts = (types: SearchFilter['types']) =>
  types.filter((type) => FOUND_TYPES.some((found) => found === type));

/** Whether anything that is looked for has a text at all. A page has only its name. */
export const searchesTexts = ({ types, titlesOnly }: SearchFilter): boolean =>
  !titlesOnly && (types.length === 0 || typesWithTexts(types).length > 0);

/**
 * Looks for words where only the server has everything: in texts, drawings, descriptions and notes. Titles are in memory, so
 * what has all of the words there is left out. Of a very long query, only the beginning counts.
 */
export async function searchTexts(
  query: string,
  limit: number,
  filter: SearchFilter,
): Promise<FoundPage> {
  // What was written a moment ago has to be found as well. While saving fails, trying again would only take time.
  if (useSaveStatus.getState().phase !== 'error') await persistence.flush();
  const words = queryWords(query).slice(0, MOST_WORDS).join(' ').slice(0, LONGEST_QUERY);
  // Each request prepares some of the texts that have changed. After an import, that takes several.
  for (let count = 0; count < MOST_REQUESTS; count++) {
    const page = await getGateway().searchTexts(words, limit, {
      ...filter,
      types: typesWithTexts(filter.types),
    });
    if (!page.isIncomplete) return page;
  }
  throw new Error('The texts could not be prepared for the search');
}
