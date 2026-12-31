import type { NavigateFunction } from 'react-router';
import { changeWiki, undoWikiHandle, useWiki } from '@/data';
import {
  addArticle,
  ancestorsOf,
  articleTitle,
  deleteArticle,
  isInTemplate,
  moveArticle,
  NO_ARTICLE_FILTER,
  nowIso,
  patch,
  withDescendants,
  type Article,
  type Id,
} from '@/domain';
import { openTopicPicker } from '@/features/topics';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { live, NOTHING_CHOSEN } from '@/shared/lib/live';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { OptionPicker } from '@/shared/ui/OptionPicker';
import { confirm, openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { setEditing, setExpanded, useArticleList } from './wiki-view';

let justCreated: Id | null = null;
/** Whether the page has to begin with writing the title. */
export const isJustCreated = (id: Id): boolean => justCreated === id;
export const noteTitleBegun = (): void => {
  justCreated = null;
};

/** Creates an article without a title, and goes there to write it. */
export function createArticle(navigate: NavigateFunction, parentId: Id | null = null): void {
  const { id } = changeWiki('Create article', (tx) => addArticle(tx, { now: nowIso(), parentId }));
  openToWrite(id, navigate, parentId);
}

/** Goes to an article that was just created, and begins with its title. */
export function openToWrite(id: Id, navigate: NavigateFunction, parentId: Id | null = null): void {
  if (parentId) setExpanded(parentId, true);
  justCreated = id;
  setEditing(true);
  void navigate(routes.article(id));
}

/** Where it is in the tree, such as “Messaging / Delivery”. */
export const placeOfArticle = (articles: ReadonlyMap<Id, Article>, id: Id): string =>
  ancestorsOf(articles, id).map(articleTitle).join(' / ');

/** The list of all articles, filtered by a tag. */
export function showArticlesWith(topicId: Id, navigate: NavigateFunction): void {
  useArticleList.setState({ filter: { ...NO_ARTICLE_FILTER, topicIds: [topicId] } });
  void navigate(routes.articles);
}

export const renameArticle = (id: Id, title: string): void =>
  changeWiki('Rename article', (tx) => patch(tx, 'articles', id, { title }));

export function moveArticleTo(id: Id, parentId: Id | null, beforeId: Id | null = null): void {
  changeWiki('Move article', (tx) => moveArticle(tx, id, parentId, beforeId));
  if (parentId) setExpanded(parentId, true);
}

export async function deleteArticles(ids: readonly Id[], onDeleted?: () => void): Promise<void> {
  const { articles } = useWiki.getState();
  const all = new Set(ids.flatMap((id) => withDescendants(articles, id)));
  const [first] = ids;
  const article = first && articles.get(first);
  if (!article) return;
  const name = ids.length === 1 ? `“${articleTitle(article)}”` : plural(ids.length, 'article');
  if (all.size > ids.length) {
    const isSure = await confirm({
      title: `Delete ${name} and what is in it?`,
      description: `${plural(all.size, 'article')} will be deleted, with their diagrams. “Undo” brings them back until this page is closed.`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!isSure) return;
  }
  onDeleted?.();
  changeWiki(`Delete ${name}`, (tx) => ids.forEach((id) => deleteArticle(tx, id)));
  toast({ title: `Deleted ${name}`, action: { label: 'Undo', onClick: undoWikiHandle() } });
}

const tagsOf = (id: Id) =>
  live(useWiki, ({ articles }) => articles.get(id)?.topicIds ?? NOTHING_CHOSEN.get());

export const chooseTags = (anchor: PopupAnchor, id: Id): void =>
  openTopicPicker(anchor, tagsOf(id), (topicIds) =>
    changeWiki('Change tags', (tx) => patch(tx, 'articles', id, { topicIds })),
  );

const TOP = 'top';

export function openPlacePicker(anchor: PopupAnchor, id: Id): void {
  openPopover(anchor, (close) => <PlacePicker id={id} onDone={close} />);
}

function PlacePicker({ id, onDone }: { id: Id; onDone: () => void }) {
  const articles = useWiki((state) => state.articles);
  const inside = new Set(withDescendants(articles, id));
  const isTemplate = isInTemplate(articles, id);
  return (
    <OptionPicker
      label="Move into"
      placeholder="Find an article…"
      multiple={false}
      options={[
        { value: TOP, label: 'Top level' },
        ...[...articles.values()]
          .filter(
            (article) =>
              !inside.has(article.id) && isInTemplate(articles, article.id) === isTemplate,
          )
          .map((article) => ({
            value: article.id,
            label: articleTitle(article),
            hint: placeOfArticle(articles, article.id),
          })),
      ]}
      value={[articles.get(id)?.parentId ?? TOP]}
      onChange={([target]) => {
        if (target) moveArticleTo(id, target === TOP ? null : target);
      }}
      onDone={onDone}
    />
  );
}
