import { useEffect, useRef, useState } from 'react';
import { searchesTexts, searchTexts, type FoundPage } from '@/data';
import { queryWords, type SearchFilter } from '@/domain';
import { reasonOf } from '@/shared/lib/format';

/** One letter is almost everywhere. */
const FEWEST_LETTERS = 2;
/** Whoever types fast does not need an answer for every letter. Longer than this, and results would feel late. */
const PAUSE = 50;

interface Answer {
  query: string;
  /** Null before the first one. */
  filter: SearchFilter | null;
  limit: number;
  /** Null when there was a `problem`. */
  page: FoundPage | null;
  problem: string | null;
}

const NO_ANSWER: Answer = { query: '', filter: null, limit: 0, page: null, problem: null };

export interface TextSearch extends Answer {
  /** The query was not answered yet. What is there is from a shorter or longer one, or only its beginning. */
  isPending: boolean;
}

/**
 * What the server finds in texts. Null as long as there is nothing to say about `query`. `useLoaded` is not enough here: it asks
 * for every letter, and does not know which query its value belongs to. `filter` has to stay the same object until it changes.
 */
export function useTextSearch(
  query: string,
  filter: SearchFilter,
  limit: number,
): TextSearch | null {
  const [answer, setAnswer] = useState<Answer>(NO_ANSWER);
  const lastRequest = useRef<Promise<Answer>>(null);
  const isEnough = searchesTexts(filter) && queryWords(query).join('').length >= FEWEST_LETTERS;

  useEffect(() => {
    if (!isEnough) return;
    let isWanted = true;
    const ask = async () => {
      // The server looks through everything each time. Requests for letters that are typed quickly must not queue up there.
      await lastRequest.current;
      if (!isWanted) return;
      lastRequest.current = searchTexts(query, limit, filter).then(
        (page) => ({ query, filter, limit, page, problem: null }),
        (error: unknown) => ({ query, filter, limit, page: null, problem: reasonOf(error) }),
      );
      const next = await lastRequest.current;
      if (isWanted) setAnswer(next);
    };
    const timer = setTimeout(() => void ask(), PAUSE);
    return () => {
      isWanted = false;
      clearTimeout(timer);
    };
  }, [query, filter, limit, isEnough]);

  if (!isEnough) return null;
  // While somebody goes on typing, what was found stays, so that nothing flickers.
  const isRelated =
    filter === answer.filter && (query.startsWith(answer.query) || answer.query.startsWith(query));
  return {
    ...answer,
    page: isRelated ? answer.page : null,
    isPending: answer.query !== query || answer.filter !== filter || answer.limit !== limit,
  };
}
