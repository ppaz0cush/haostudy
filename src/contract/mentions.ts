import type { Id, IsoDateTime, LinkedItem } from '@/domain';

/**
 * A concept or question whose text links to another one, or a board with a shape that does. The text of a question is its
 * answer.
 */
export interface Mention {
  type: LinkedItem['type'] | 'board';
  id: Id;
  title: string;
  archivedAt: IsoDateTime | null;
  /** The blocks of its text with the link, or with a mindmap that has it, in their order. None for a board. */
  blockIds: Id[];
}

export interface MentionPage {
  items: Mention[];
  total: number;
  /** The `offset` of the next page. */
  next: number | null;
}
