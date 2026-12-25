import { useLocation } from 'react-router';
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
