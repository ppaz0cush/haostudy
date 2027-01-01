import { useLocation, useNavigate, useSearchParams } from 'react-router';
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

/**
 * The drawing of a concept that its address asks for on the full screen (`/concepts/<id>?drawing=<drawing>`), for the page of the concept. Closing it leads to that page, and
 * going back from there to where the user was before the drawing.
 */
export function usePageDrawing(): { drawingId: Id | null; close: () => void } {
  const [query] = useSearchParams();
  const navigate = useNavigate();
  return {
    drawingId: query.get(DRAWING),
    close: () => {
      const rest = new URLSearchParams(window.location.search);
      rest.delete(DRAWING);
      void navigate({ search: rest.toString(), hash: window.location.hash }, { replace: true });
    },
  };
}
