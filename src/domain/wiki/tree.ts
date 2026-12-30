import type { Id } from '../entities/common';
import type { Article } from './records';

/** Articles by the one that they are in; those at the top under null. */
export type ArticleTree = ReadonlyMap<Id | null, readonly Article[]>;

/**
 * The articles in the order of the user. One whose parent is gone, or that would be inside of itself after two computers have
 * moved articles at once, is at the top, so that none ever disappears.
 */
export function articleTree(articles: ReadonlyMap<Id, Article>): ArticleTree {
  const isAttached = new Map<Id, boolean>();
  const reachesTop = (article: Article, seen: ReadonlySet<Id>): boolean => {
    const known = isAttached.get(article.id);
    if (known !== undefined) return known;
    if (article.parentId === null) return true;
    const parent = articles.get(article.parentId);
    const result = parent
      ? !seen.has(parent.id) && reachesTop(parent, new Set([...seen, parent.id]))
      : true;
    isAttached.set(article.id, result);
    return result;
  };
  const tree = new Map<Id | null, Article[]>();
  for (const article of articles.values()) {
    const { parentId } = article;
    const isInside =
      parentId !== null && articles.has(parentId) && reachesTop(article, new Set([article.id]));
    const place = isInside ? parentId : null;
    tree.set(place, [...(tree.get(place) ?? []), article]);
  }
  for (const siblings of tree.values()) {
    siblings.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
  }
  return tree;
}

/** The article and everything in it, at any depth. */
export function withDescendants(articles: ReadonlyMap<Id, Article>, id: Id): Id[] {
  const tree = articleTree(articles);
  const visit = (current: Id): Id[] => [
    current,
    ...(tree.get(current) ?? []).flatMap((child) => visit(child.id)),
  ];
  return articles.has(id) ? visit(id) : [];
}

/** The articles that this one is in, from the top down, without itself. */
export function ancestorsOf(articles: ReadonlyMap<Id, Article>, id: Id): Article[] {
  const path: Article[] = [];
  const seen = new Set([id]);
  let parentId = articles.get(id)?.parentId ?? null;
  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = articles.get(parentId);
    if (!parent) break;
    path.unshift(parent);
    parentId = parent.parentId;
  }
  return path;
}

/** An article never goes into itself. */
export const canMoveInto = (
  articles: ReadonlyMap<Id, Article>,
  id: Id,
  parentId: Id | null,
): boolean => parentId === null || !withDescendants(articles, id).includes(parentId);

/** What an article is called where it has no title yet. */
export const articleTitle = ({ title }: Pick<Article, 'title'>): string =>
  title.replace(/\s+/g, ' ').trim() || 'Untitled';
