import { FilePlus2, FolderInput, Pencil, Tags, Trash2 } from 'lucide-react';
import type { NavigateFunction } from 'react-router';
import { useWiki } from '@/data';
import { withDescendants, type Article, type Id } from '@/domain';
import { copyLink, openInNewTab, routes } from '@/navigation';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { chooseTags, deleteArticles, openPlacePicker } from './article-actions';
import { openNewArticle, templateItem } from './template-actions';

interface ArticleMenuOptions {
  navigate: NavigateFunction;
  anchor: PopupAnchor;
  onRename?: (() => void) | undefined;
  /** Called before the article disappears. */
  onDeleted?: ((ids: ReadonlySet<Id>) => void) | undefined;
}

export function articleMenu(
  article: Article,
  { navigate, anchor, onRename, onDeleted }: ArticleMenuOptions,
): MenuEntry[] {
  const { id } = article;
  return [
    openInNewTab(routes.article(id)),
    copyLink(routes.article(id)),
    { type: 'separator' },
    {
      label: 'New article inside',
      icon: FilePlus2,
      onSelect: () => openNewArticle(anchor, navigate, id),
    },
    ...(onRename ? [{ label: 'Rename', icon: Pencil, onSelect: onRename }] : []),
    { label: 'Tags…', icon: Tags, onSelect: () => chooseTags(anchor, id) },
    { label: 'Move to…', icon: FolderInput, onSelect: () => openPlacePicker(anchor, id) },
    templateItem(article, anchor, navigate),
    { type: 'separator' },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: () =>
        void deleteArticles([id], () =>
          onDeleted?.(new Set(withDescendants(useWiki.getState().articles, id))),
        ),
    },
  ];
}
