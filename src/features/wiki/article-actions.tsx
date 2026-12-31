import type { NavigateFunction } from 'react-router';
import { changeWiki, undoWikiHandle, useWiki } from '@/data';
import {
  addArticle,
  articleTitle,
  deleteArticle,
  NO_ARTICLE_FILTER,
  nowIso,
  patch,
  type Article,
  type Id,
  type Subpage,
} from '@/domain';
import { subpagePath } from '@/features/subpages';
import { openTopicPicker } from '@/features/topics';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { live, NOTHING_CHOSEN } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { toast } from '@/shared/ui/toast';
import { articleTableView } from './article-table-store';
import { setEditing } from './wiki-view';

let justCreated: Id | null = null;
/** Whether the page has to begin with writing the title. */
export const isJustCreated = (id: Id): boolean => justCreated === id;
export const noteTitleBegun = (): void => {
  justCreated = null;
};

/** Creates an article without a title on these pages, and goes there to write it. */
export function createArticle(navigate: NavigateFunction, subpageIds: readonly Id[] = []): void {
  const { id } = changeWiki('Create wiki', (tx) => addArticle(tx, { now: nowIso(), subpageIds }));
  openToWrite(id, navigate);
}

/** Goes to an article that was just created, and begins with its title. */
export function openToWrite(id: Id, navigate: NavigateFunction): void {
  justCreated = id;
  setEditing(true);
  void navigate(routes.article(id));
}

/** The pages that it is on, such as “Messaging / Delivery”, for where only its title is shown. */
export const placeOfArticle = (
  { subpageIds }: Article,
  subpages: ReadonlyMap<Id, Subpage>,
): string =>
  subpageIds
    .flatMap((id) => {
      const subpage = subpages.get(id);
      return subpage ? [subpagePath(subpage, subpages)] : [];
    })
    .join(', ');

/** The list of all articles, filtered by a tag. */
export function showArticlesWith(topicId: Id, navigate: NavigateFunction): void {
  articleTableView.store.setState({ filter: { ...NO_ARTICLE_FILTER, topicIds: [topicId] } });
  void navigate(routes.articles);
}

export const renameArticle = (id: Id, title: string): void =>
  changeWiki('Rename wiki', (tx) => patch(tx, 'articles', id, { title }));

export function deleteArticles(ids: readonly Id[]): void {
  const { articles } = useWiki.getState();
  const [first] = ids;
  const article = first && articles.get(first);
  if (!article) return;
  const name = ids.length === 1 ? `“${articleTitle(article)}”` : plural(ids.length, 'wiki');
  changeWiki(`Delete ${name}`, (tx) => ids.forEach((id) => deleteArticle(tx, id)));
  toast({ title: `Deleted ${name}`, action: { label: 'Undo', onClick: undoWikiHandle() } });
}

const tagsOf = (id: Id) =>
  live(useWiki, ({ articles }) => articles.get(id)?.topicIds ?? NOTHING_CHOSEN.get());

export const chooseTags = (anchor: PopupAnchor, id: Id): void =>
  openTopicPicker(anchor, tagsOf(id), (topicIds) =>
    changeWiki('Change tags', (tx) => patch(tx, 'articles', id, { topicIds })),
  );
