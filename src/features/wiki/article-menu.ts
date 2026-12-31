import { Pencil, Tags, Trash2 } from 'lucide-react';
import type { NavigateFunction } from 'react-router';
import type { Article } from '@/domain';
import { choosePagesEntry } from '@/features/subpages';
import { copyLink, openInNewTab, routes } from '@/navigation';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { chooseTags, deleteArticles } from './article-actions';
import { SCOPE } from './article-table-store';
import { templateItem } from './template-actions';

interface ArticleMenuOptions {
  navigate: NavigateFunction;
  anchor: PopupAnchor;
  onRename?: (() => void) | undefined;
  /** Called before the article disappears. */
  onDeleted?: (() => void) | undefined;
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
    ...(onRename ? [{ label: 'Rename', icon: Pencil, onSelect: onRename }] : []),
    { label: 'Tags…', icon: Tags, onSelect: () => chooseTags(anchor, id) },
    ...(article.isTemplate ? [] : [choosePagesEntry(SCOPE, [id], anchor)]),
    templateItem(article, anchor, navigate),
    { type: 'separator' },
    {
      label: 'Delete',
      icon: Trash2,
      danger: true,
      onSelect: () => {
        onDeleted?.();
        deleteArticles([id]);
      },
    },
  ];
}
