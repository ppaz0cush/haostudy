import { useLocation, useNavigate, useSearchParams, type NavigateOptions } from 'react-router';
import { useMemo } from 'react';
import { create } from 'zustand';
import type { Id } from '@/domain';

/** A block of a text that somebody wants to see. */
export interface PassageTarget {
  blockId: Id;
  /** Different when somebody asks for the same one again. */
  request: number;
}

/** How often a passage was chosen, because choosing the same one again leaves the address as it is. */
export const useRequests = create<{ page: number; panel: number }>()(() => ({ page: 0, panel: 0 }));

export const askAgain = (place: 'page' | 'panel'): void =>
  useRequests.setState((before) => ({ [place]: before[place] + 1 }));

/** The block that the end of an address names. */
export function blockIn(hash: string): Id | undefined {
  try {
    return decodeURIComponent(hash.slice(1)) || undefined;
  } catch {
    return undefined;
  }
}

/** The passage that the address of a full page leads to (`/concepts/<id>#<block>`). */
export function usePagePassage(): PassageTarget | null {
  const blockId = blockIn(useLocation().hash);
  const request = useRequests(({ page }) => page);
  return blockId ? { blockId, request } : null;
}

const DRAWING = 'drawing';
const FIND = 'find';

/** Words that he has looked for, and that are somewhere on the drawing that is open. */
interface FoundWords {
  words: string;
  /** Different when he looks for the same again. */
  request: number;
}

export function useFoundWords(): FoundWords | null {
  const [query] = useSearchParams();
  const request = useRequests(({ page }) => page);
  const words = query.get(FIND);
  return useMemo(() => (words ? { words, request } : null), [words, request]);
}

/** On whose page the drawing is, when that is not the page that the address names: it was opened in the side panel. */
const DRAWING_OF = 'of';
const PAGE_OF_CONCEPT = /^\/concepts\/([\w-]+)$/;

/** What the router keeps with a place where a drawing is open: how far back the place before it is, as the router counts them. It stays with what is opened beside the drawing. */
interface DrawingState {
  before?: number | undefined;
}
const placeInHistory = (): number | undefined =>
  (window.history.state as { idx?: number } | null)?.idx;

/**
 * The drawing that the address asks for on the full screen: `/concepts/<id>?drawing=<drawing>`. Going back closes it. `close` leads to where it was opened, and for somebody who
 * came with the address to the page that it is on.
 */
export function usePageDrawing(): {
  drawingId: Id | null;
  /** The concept on whose page it is. */
  pageOf: Id | null;
  open: (drawingId: Id, pageOf: Id | null) => void;
  close: () => void;
} {
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const { pathname, state } = useLocation() as { pathname: string; state: DrawingState | null };
  const shownPage = PAGE_OF_CONCEPT.exec(pathname)?.[1] ?? null;
  const go = (change: (next: URLSearchParams) => void, options: NavigateOptions) => {
    const next = new URLSearchParams(window.location.search);
    change(next);
    const search = next.toString().replaceAll('%3A', ':');
    void navigate({ search, hash: window.location.hash }, options);
  };
  return {
    drawingId: query.get(DRAWING),
    pageOf: query.get(DRAWING_OF) ?? shownPage,
    open: (drawingId, pageOf) => {
      if (new URLSearchParams(window.location.search).get(DRAWING) === drawingId) return;
      go(
        (next) => {
          // The panel is beside the page, and not beside the drawing. It is there again when the drawing is closed.
          next.delete('peek');
          next.delete(FIND);
          next.set(DRAWING, drawingId);
          next.delete(DRAWING_OF);
          if (pageOf && pageOf !== shownPage) next.set(DRAWING_OF, pageOf);
        },
        { state: { before: placeInHistory() } satisfies DrawingState },
      );
    },
    close: () => {
      const [before, now] = [state?.before, placeInHistory()];
      if (before !== undefined && now !== undefined && before < now) {
        return void navigate(before - now);
      }
      go(
        (next) => {
          const owner = next.get(DRAWING_OF);
          next.delete(DRAWING);
          next.delete(DRAWING_OF);
          next.delete(FIND);
          next.delete('peek');
          if (owner) next.set('peek', `concept:${owner}`);
        },
        { replace: true },
      );
    },
  };
}
