import { useEffect, useRef, useState } from 'react';
import { IS_WIKI } from '@/shared/config/space';
import { searchTexts, type FoundPage } from '@/data';
import { queryWords } from '@/domain';
import { reasonOf } from '@/shared/lib/format';

/** One letter is almost everywhere. */
const FEWEST_LETTERS = 2;
/** What fits below the titles. Whoever wants less writes another word. */
const MOST_RESULTS = 8;
/** Whoever types fast does not need an answer for every letter. Longer than this, and results would feel late. */
const PAUSE = 50;

interface Answer {
  query: string;
  /** Null when there was a `problem`. */
  page: FoundPage | null;
  problem: string | null;
}

export interface TextSearch extends Answer {
  /** The query was not answered yet. What is there is from a shorter or longer one. */
  isPending: boolean;
}

/**
 * What the server finds in texts. Null as long as there is nothing to say about `query`. `useLoaded` is not enough here: it asks
 * for every letter, and does not know which query its value belongs to.
 */
export function useTextSearch(query: string): TextSearch | null {
  const [answer, setAnswer] = useState<Answer>({ query: '', page: null, problem: null });
  const lastRequest = useRef<Promise<Answer>>(null);
  const isEnough = !IS_WIKI && queryWords(query).join('').length >= FEWEST_LETTERS;

  useEffect(() => {
    if (!isEnough) return;
    let isWanted = true;
    const ask = async () => {
      // The server looks through everything each time. Requests for letters that are typed quickly must not queue up there.
      await lastRequest.current;
      if (!isWanted) return;
      lastRequest.current = searchTexts(query, MOST_RESULTS).then(
        (page) => ({ query, page, problem: null }),
        (error: unknown) => ({ query, page: null, problem: reasonOf(error) }),
      );
      const next = await lastRequest.current;
      if (isWanted) setAnswer(next);
    };
    const timer = setTimeout(() => void ask(), PAUSE);
    return () => {
      isWanted = false;
      clearTimeout(timer);
    };
  }, [query, isEnough]);

  if (!isEnough) return null;
  // While somebody goes on typing, what was found stays, so that nothing flickers.
  const isRelated = query.startsWith(answer.query) || answer.query.startsWith(query);
  return {
    ...answer,
    page: isRelated ? answer.page : null,
    isPending: answer.query !== query,
  };
}
