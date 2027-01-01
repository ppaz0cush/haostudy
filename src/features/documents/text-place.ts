import { createContext } from 'react';
import type { Id } from '@/domain';

/** What a part of a text needs to know about where it is. */
export interface TextPlace {
  /** The concept whose page it is. */
  ownerId: Id;
  /** Null as long as nothing is stored. */
  documentId: Id | null;
  /** Counts as a change of the concept. */
  onEdited?: (() => void) | undefined;
}

/** Null where a text is only looked at, such as an earlier version of one. */
export const TextPlaceContext = createContext<TextPlace | null>(null);
