import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { reasonOf } from '@/shared/lib/format';

interface Pages<P> {
  pages: P[];
  problem?: string;
  isLoading: boolean;
}

/**
 * Like `useLoaded` for a long list. `load` gets the pages before the one that it has to read. When `trigger` changes,
 * as many pages as there were are read again, so that the user keeps the place.
 */
export function usePages<P extends { next: unknown }, K>(
  trigger: K,
  load: (before: readonly P[], trigger: K) => Promise<P>,
) {
  const [state, setState] = useState<Pages<P>>({ pages: [], isLoading: true });
  const turn = useRef(0);

  const read = (cause: K, known: readonly P[], count: number) => {
    const own = ++turn.current;
    const isWanted = () => own === turn.current;
    const readPages = async () => {
      const pages = [...known];
      while (isWanted() && pages.length < count && pages.at(-1)?.next !== null) {
        pages.push(await load(pages, cause));
      }
      return pages;
    };
    readPages().then(
      (pages) => isWanted() && setState({ pages, isLoading: false }),
      (error: unknown) =>
        isWanted() &&
        setState((earlier) => ({ ...earlier, isLoading: false, problem: reasonOf(error) })),
    );
  };
  const readAgain = (cause: K) => read(cause, [], Math.max(1, state.pages.length));
  const start = useEffectEvent(readAgain);

  useEffect(() => {
    start(trigger);
    return () => {
      turn.current += 1;
    };
  }, [trigger]);

  const last = state.pages.at(-1);
  return {
    ...state,
    hasMore: last !== undefined && last.next !== null,
    showMore: () => {
      setState((earlier) => ({ ...earlier, isLoading: true }));
      read(trigger, state.pages, state.pages.length + 1);
    },
    reload: () => readAgain(trigger),
  };
}
