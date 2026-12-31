import type { Id } from '../entities/common';
import { matchesDate, type DateFilter } from '../queries/date-filter';
import type { Article } from './records';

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

/** Everything but the words, which the search compares. */
export const matchesArticle = (
  article: Article,
  { topicIds, created, modified }: ArticleFilter,
  now: Date,
): boolean =>
  topicIds.every((id) => article.topicIds.includes(id)) &&
  matchesDate(article.createdAt, created, now) &&
  matchesDate(article.updatedAt, modified, now);
