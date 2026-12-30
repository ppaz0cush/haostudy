import type { EntityState } from '@/data';
import {
  articleTitle,
  isSameName,
  rankByText,
  type Article,
  type Id,
  type LinkedItem,
} from '@/domain';

/**
 * What the list behind “@” offers: a concept or question, or an article in the Wiki, or a new one with this title. “none” is not shown. It comes
 * first when nothing fits, so that Enter ends the line of somebody who writes “as @levelsio says”, and creates nothing.
 */
export type MentionOption =
  | (LinkedItem & { title: string; hint?: string })
  | { type: 'article'; id: Id; title: string; hint?: string }
  | { type: 'new'; title: string }
  | { type: 'none' };

type Knowledge = Pick<EntityState, 'concepts' | 'questions' | 'topics'>;

const MAX_OPTIONS = 8;

/**
 * The text before “@” or “/” ends like the name in an e-mail address or like “and” in “and/or”, or with a backtick, which
 * begins code. In a language without spaces, a word may come first.
 */
export const continuesWord = (textBefore: string): boolean =>
  /[\p{Script=Latin}\d._%+`-]$/u.test(textBefore);

/** Nobody calls a concept like this, so it is a text with an “@” in it. */
const isSentence = (text: string): boolean =>
  text.length > 60 || text.split(/\s+/).length > 6 || /[.,;:!?](\s|$)/.test(text);

/** Nothing means that the user is not looking for anything, and the list should go. */
export function mentionOptions(
  query: string,
  { concepts, questions, topics }: Knowledge,
  /** Whose text it is. It does not link to itself. */
  ownerId: Id,
): MentionOption[] {
  if (/^\s/.test(query)) return [];
  const items = [
    ...[...concepts.values()].map((concept) => ({ type: 'concept' as const, item: concept })),
    ...[...questions.values()].map((question) => ({ type: 'question' as const, item: question })),
  ].filter(({ item }) => item.archivedAt === null && item.id !== ownerId);

  const title = query.trim();
  const found = title
    ? rankByText(items, title, ({ item }) => item.title, MAX_OPTIONS)
    : items
        .toSorted((a, b) => b.item.updatedAt.localeCompare(a.item.updatedAt))
        .slice(0, MAX_OPTIONS);
  const options = found.map(({ type, item }): MentionOption => ({
    type,
    id: item.id,
    title: item.title,
    hint: topics.get(item.topicIds[0] ?? '')?.name,
  }));

  const isNew = ![...concepts.values()].some(
    (concept) => concept.archivedAt === null && isSameName(concept.title, title),
  );
  if (!title || !isNew || isSentence(title)) return options;
  return [
    ...(options.length === 0 ? [{ type: 'none' as const }] : options),
    { type: 'new', title },
  ];
}

/** The same in the Wiki, which only has articles. */
export function articleOptions(
  query: string,
  articles: ReadonlyMap<Id, Article>,
  ownerId: Id,
): MentionOption[] {
  if (/^\s/.test(query)) return [];
  const items = [...articles.values()].filter(({ id, title }) => id !== ownerId && title.trim());
  const title = query.trim();
  const found = title
    ? rankByText(items, title, (article) => article.title, MAX_OPTIONS)
    : items.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_OPTIONS);
  const options = found.map((article): MentionOption => {
    const parent = article.parentId ? articles.get(article.parentId) : undefined;
    return {
      type: 'article',
      id: article.id,
      title: article.title,
      ...(parent && { hint: articleTitle(parent) }),
    };
  });
  const isNew = !items.some((article) => isSameName(article.title, title));
  if (!title || !isNew || isSentence(title)) return options;
  return [
    ...(options.length === 0 ? [{ type: 'none' as const }] : options),
    { type: 'new', title },
  ];
}
