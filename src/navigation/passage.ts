import { useLocation } from 'react-router';
import type { Id } from '@/domain';

/** A block of a text that somebody wants to see. */
export interface PassageTarget {
  blockId: Id;
  /** Different when somebody asks for the same one again. */
  request: number;
}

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
  return blockId ? { blockId, request: 0 } : null;
}
