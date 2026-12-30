import type { Id, IsoDateTime } from '../entities/common';
import type { Article } from './records';

/** Days as the user sees them, “2027-01-31”. An end that is missing is open. */
export type DateFilter =
  | { type: 'any' }
  /** Today is the last of them. */
  | { type: 'last'; days: number }
  | { type: 'between'; from: string | null; to: string | null };

export interface ArticleFilter {
  text: string;
  /** All of these. */
  topicIds: readonly Id[];
  created: DateFilter;
  modified: DateFilter;
}

export const NO_ARTICLE_FILTER: ArticleFilter = {
  text: '',
  topicIds: [],
  created: { type: 'any' },
  modified: { type: 'any' },
};

/** The day of a moment where the user is. */
export function dayOf(at: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${String(at.getFullYear()).padStart(4, '0')}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

export function matchesDate(at: IsoDateTime, filter: DateFilter, now: Date): boolean {
  if (filter.type === 'any') return true;
  const day = dayOf(new Date(at));
  if (filter.type === 'last') {
    const first = new Date(now.getFullYear(), now.getMonth(), now.getDate() - filter.days + 1);
    return day >= dayOf(first);
  }
  return (!filter.from || day >= filter.from) && (!filter.to || day <= filter.to);
}

export const isArticleFiltered = ({ text, topicIds, created, modified }: ArticleFilter): boolean =>
  text.trim() !== '' || topicIds.length > 0 || created.type !== 'any' || modified.type !== 'any';

/** Everything but the words, which the search compares. */
export const matchesArticle = (
  article: Article,
  { topicIds, created, modified }: ArticleFilter,
  now: Date,
): boolean =>
  topicIds.every((id) => article.topicIds.includes(id)) &&
  matchesDate(article.createdAt, created, now) &&
  matchesDate(article.updatedAt, modified, now);
