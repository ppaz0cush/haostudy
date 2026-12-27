import type { Id, IsoDateTime } from '@/domain';

export const FOUND_TYPES = ['concept', 'question', 'topic', 'board'] as const;

/** What a search can have at most. Every word is looked for in every text, one after the other. */
export const LONGEST_QUERY = 200;
export const MOST_WORDS = 10;

/** Something that has all of the words, wherever in it they are. */
export interface FoundItem {
  type: (typeof FOUND_TYPES)[number];
  id: Id;
  title: string;
  /** The note of a question. */
  description: string;
  archivedAt: IsoDateTime | null;
  /** Where the words are that the title does not have. The text of a question is its answer. */
  foundIn: 'title' | 'description' | 'text' | 'drawing';
  /** The part of the text or of its drawings with the most of the words, and the block that it is from. */
  excerpt: string | null;
  blockId: Id | null;
}

export interface FoundPage {
  items: FoundItem[];
  total: number;
  /** The `offset` of the next page. */
  next: number | null;
  /** Some texts are not prepared for the search yet, so something can be missing. Asking again goes on with them. */
  isIncomplete?: true;
}
