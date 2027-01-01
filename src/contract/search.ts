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
  /** The note of a question, and in Tech and Life what was missed. */
  description: string;
  archivedAt: IsoDateTime | null;
  /** Where the words are that the title does not have. The text of a question is its answer. */
  foundIn: 'title' | 'description' | 'text' | 'drawing';
  /** The part of the text or of its drawings with the most of the words, and the block that it is from. */
  excerpt: string | null;
  blockId: Id | null;
  /** The words that the note is on, if the excerpt is from one in the text. */
  noteOn: string | null;
  /** The drawing that the excerpt is from, and its kind, as in `DrawingContent`. */
  drawing: { id: Id; format: string } | null;
}

export interface FoundPage {
  items: FoundItem[];
  total: number;
  /** The `offset` of the next page. */
  next: number | null;
  /** Some texts are not prepared for the search yet, so something can be missing. Asking again goes on with them. */
  isIncomplete?: true;
}
