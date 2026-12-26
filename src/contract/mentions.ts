import type { Id, IsoDateTime, LinkedItem } from '@/domain';

/** A concept or question whose text links to another one. The text of a question is its answer. */
export interface Mention extends LinkedItem {
  title: string;
  archivedAt: IsoDateTime | null;
  /** The blocks of its text with the link, in their order. */
  blockIds: Id[];
}

export interface MentionPage {
  items: Mention[];
  total: number;
  /** The `offset` of the next page. */
  next: number | null;
}
