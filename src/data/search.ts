import { LONGEST_QUERY, MOST_WORDS, type FoundPage } from '@/contract';
import { queryWords } from '@/domain';
import { handOverInput } from '@/shared/lib/waiting-input';
import { getGateway, persistence, useSaveStatus } from './persistence';

export type { FoundItem, FoundPage } from '@/contract';

/**
 * Looks for words where only the server has everything: in texts, drawings, descriptions and notes. Titles are in memory, so
 * what has all of the words there is left out. Of a very long query, only the beginning counts.
 */
export async function searchTexts(query: string, limit: number): Promise<FoundPage> {
  // What was written a moment ago has to be found as well. While saving fails, trying again would only take time.
  handOverInput();
  if (useSaveStatus.getState().phase !== 'error') await persistence.flush();
  const words = queryWords(query).slice(0, MOST_WORDS).join(' ').slice(0, LONGEST_QUERY);
  return getGateway().searchTexts(words, limit);
}
