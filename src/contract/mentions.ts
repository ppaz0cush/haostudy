import type { Id } from '@/domain';

/** A concept whose page leads to another one, in its text or in a drawing on it. */
export interface Mention {
  id: Id;
  title: string;
  /** The blocks of its page with the link, or with a drawing that has it, in their order. */
  blockIds: Id[];
}

export interface MentionPage {
  items: Mention[];
  total: number;
  /** The `offset` of the next page. */
  next: number | null;
}
