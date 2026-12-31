import { Link } from 'react-router';
import { useEntities } from '@/data';
import { articleTitle, matchesArticle, type Article, type ArticleFilter } from '@/domain';
import { useSubpageColumn, useSubpageGrouping } from '@/features/subpages';
import { TopicTags, useTopicGrouping } from '@/features/topics';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { CELL_TEXT, type DataTableColumn, type TableGrouping } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { chooseTags, renameArticle } from './article-actions';
import { SCOPE } from './article-table-store';

interface ColumnOptions {
  /** One place in the table, because the same row can be in several groups. */
  renamingKey: string | null;
  onRenamed: () => void;
}

export function useArticleColumns({
  renamingKey,
  onRenamed,
}: ColumnOptions): DataTableColumn<Article>[] {
  const topics = useEntities((state) => state.topics);
  const subpageColumn = useSubpageColumn<Article>(SCOPE);
  const tagNames = ({ topicIds }: Article) =>
    topicIds.flatMap((id) => topics.get(id)?.name ?? []).join(', ');
  return [
    {
      id: 'title',
      header: 'Wiki',
      width: 320,
      minWidth: 180,
      grow: true,
      hideable: false,
      compare: (a, b) => articleTitle(a).localeCompare(articleTitle(b)),
      text: articleTitle,
      render: (article, key) =>
        key === renamingKey ? (
          <InlineEdit
            label="Title"
            value={article.title}
            autoFocus
            onCommit={(title) => renameArticle(article.id, title)}
            onDone={onRenamed}
          />
        ) : (
          <Link
            to={routes.article(article.id)}
            onClick={(event) => event.stopPropagation()}
            title={articleTitle(article)}
            className={cn(
              CELL_TEXT,
              'font-medium hover:underline',
              !article.title.trim() && 'text-fg-faint',
            )}
          >
            {articleTitle(article)}
          </Link>
        ),
    },
    {
      id: 'tags',
      header: 'Tags',
      width: 220,
      compare: (a, b) => tagNames(a).localeCompare(tagNames(b)),
      render: ({ topicIds }) => <TopicTags ids={topicIds} />,
      edit: ({ id }, anchor) => chooseTags(anchor, id),
    },
    ...subpageColumn,
    {
      id: 'modified',
      header: 'Modified',
      width: 110,
      descendingFirst: true,
      compare: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
      render: ({ updatedAt }) => <RelativeTime at={updatedAt} className="text-fg-muted" />,
    },
    {
      id: 'created',
      header: 'Created',
      width: 110,
      descendingFirst: true,
      compare: (a, b) => a.createdAt.localeCompare(b.createdAt),
      render: ({ createdAt }) => <RelativeTime at={createdAt} className="text-fg-muted" />,
    },
  ];
}

export const useArticleGroupings = (): TableGrouping<Article>[] => [
  useTopicGrouping<Article>(SCOPE),
  useSubpageGrouping<Article>(SCOPE),
];

/** Small and large letters are the same, and so are letters with and without accents. */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();

export function filterArticles(articles: readonly Article[], filter: ArticleFilter): Article[] {
  const words = plain(filter.text).split(/\s+/).filter(Boolean);
  const now = new Date();
  return articles.filter((article) => {
    const title = plain(articleTitle(article));
    return words.every((word) => title.includes(word)) && matchesArticle(article, filter, now);
  });
}
