import { CalendarPlus, Clock, FileText, Plus, Tags, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useEntities, useWiki } from '@/data';
import {
  articleTitle,
  isArticleFiltered,
  matchesArticle,
  NO_ARTICLE_FILTER,
  type Article,
  type ArticleFilter,
  type Id,
} from '@/domain';
import { TopicPicker, TopicTags } from '@/features/topics';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/format';
import { live } from '@/shared/lib/live';
import { keyOf, SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import {
  arrangeRows,
  CELL_TEXT,
  DataTable,
  useTableKeys,
  type DataTableColumn,
  type DataTableHandle,
} from '@/shared/ui/data-table';
import { EmptyState } from '@/shared/ui/feedback';
import { FilterButton } from '@/shared/ui/FilterButton';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { SearchInput } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { SelectionBar } from '@/shared/ui/SelectionBar';
import {
  articleMenu,
  chooseTags,
  createArticle,
  deleteArticles,
  placeOfArticle,
  renameArticle,
} from './article-actions';
import { DateFilterButton } from './DateFilterButton';
import { setArticleFilter, useArticleList } from './wiki-view';

const NOTHING: ReadonlySet<string> = new Set();
/** Small and large letters are the same, and so are letters with and without accents. */
const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();

function matching(articles: readonly Article[], filter: ArticleFilter): Article[] {
  const words = plain(filter.text).split(/\s+/).filter(Boolean);
  const now = new Date();
  return articles.filter((article) => {
    const title = plain(articleTitle(article));
    return words.every((word) => title.includes(word)) && matchesArticle(article, filter, now);
  });
}

/** The first page of the Wiki. */
export function ArticlesPage() {
  useDocumentTitle('All articles');
  const navigate = useNavigate();
  const articles = useWiki((state) => state.articles);
  const topics = useEntities((state) => state.topics);
  const { filter, layout } = useArticleList();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [selection, setSelection] = useState(NOTHING);
  const list = useRef<DataTableHandle>(null);
  const goToTable = useTableKeys(list);
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());

  const columns = useMemo((): DataTableColumn<Article>[] => {
    const tagNames = (article: Article) =>
      article.topicIds.flatMap((id) => topics.get(id)?.name ?? []).join(', ');
    return [
      {
        id: 'title',
        header: 'Title',
        width: 320,
        minWidth: 180,
        grow: true,
        hideable: false,
        compare: (a, b) => articleTitle(a).localeCompare(articleTitle(b)),
        text: articleTitle,
        render: (article, key) =>
          renaming === key ? (
            <InlineEdit
              label="Title"
              value={article.title}
              autoFocus
              onCommit={(title) => renameArticle(article.id, title)}
              onDone={() => setRenaming(null)}
            />
          ) : (
            <span
              className={cn(CELL_TEXT, 'font-medium', !article.title.trim() && 'text-fg-faint')}
            >
              {articleTitle(article)}
            </span>
          ),
      },
      {
        id: 'place',
        header: 'Inside of',
        width: 220,
        compare: (a, b) =>
          placeOfArticle(articles, a.id).localeCompare(placeOfArticle(articles, b.id)),
        render: ({ id }) => (
          <span className={cn(CELL_TEXT, 'text-fg-muted')}>{placeOfArticle(articles, id)}</span>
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
  }, [articles, renaming, topics]);

  const found = useMemo(() => matching([...articles.values()], filter), [articles, filter]);
  const table = {
    sorting: [...layout.sorting],
    hiddenColumns: [...layout.hiddenColumns],
    columnOrder: [...layout.columnOrder],
    columnWidths: { ...layout.columnWidths },
    groupBy: null,
  };
  const rows = arrangeRows(found, columns, table);
  // What is filtered away is not selected any more, so nobody deletes what he does not see.
  const selected = found.filter(({ id }) => selection.has(id)).map(({ id }) => id);
  const isFiltered = isArticleFiltered(filter);
  const visit = ({ id }: { id: Id }) => void navigate(routes.article(id));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="All articles"
        meta={
          isFiltered
            ? `${found.length} of ${plural(articles.size, 'article')}`
            : plural(articles.size, 'article')
        }
        actions={
          <Button variant="primary" icon={Plus} onClick={() => createArticle(navigate)}>
            New article
          </Button>
        }
      />
      {selected.length > 0 ? (
        <SelectionBar
          label={plural(selected.length, 'article')}
          onClear={() => setSelection(NOTHING)}
        >
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => void deleteArticles(selected)}
          >
            Delete
          </Button>
        </SelectionBar>
      ) : (
        <div className="@container flex min-h-11 shrink-0 flex-wrap items-center gap-1.5 px-3 py-1.5">
          <SearchInput
            ref={search}
            onKeyDown={goToTable}
            value={filter.text}
            onValueChange={(text) => setArticleFilter({ text })}
            placeholder="Filter by title"
            aria-label="Filter articles"
            className="w-64"
          />
          <FilterButton
            icon={Tags}
            label="Tags"
            summary={filter.topicIds.flatMap((id) => topics.get(id)?.name ?? []).join(', ')}
            onOpen={(anchor) =>
              openPopover(anchor, () => (
                <TopicPicker
                  value={live(useArticleList, (state) => state.filter.topicIds)}
                  onChange={(topicIds) => setArticleFilter({ topicIds })}
                  canCreate={false}
                />
              ))
            }
            onClear={() => setArticleFilter({ topicIds: [] })}
          />
          <DateFilterButton icon={Clock} label="Modified" field="modified" />
          <DateFilterButton icon={CalendarPlus} label="Created" field="created" />
          {isFiltered && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => useArticleList.setState({ filter: NO_ARTICLE_FILTER })}
            >
              Clear all
            </Button>
          )}
        </div>
      )}
      <DataTable
        ref={list}
        label="Articles"
        rows={rows}
        columns={columns}
        layout={table}
        onLayoutChange={(patch) =>
          useArticleList.setState((state) => ({ layout: { ...state.layout, ...patch } }))
        }
        onOpen={visit}
        openId={null}
        selection={new Set(selected)}
        onSelectionChange={setSelection}
        getMenu={(article, anchor, key) =>
          articleMenu(article, { navigate, anchor, onRename: () => setRenaming(key) })
        }
        onRowKey={(event, article, cell, key) => {
          if (keyOf(event.nativeEvent) === SHORTCUTS.tableRename.keys) setRenaming(key);
          else if (keyOf(event.nativeEvent) === SHORTCUTS.tableTopics.keys)
            chooseTags(cell('tags'), article.id);
          else return;
          event.preventDefault();
        }}
        scrollKey="articles"
        empty={
          isFiltered ? (
            <EmptyState
              icon={FileText}
              title="No article matches"
              description="Take a filter away to see more."
              action={
                <Button onClick={() => useArticleList.setState({ filter: NO_ARTICLE_FILTER })}>
                  Clear all filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={FileText}
              title="No articles yet"
              description="An article has a text, diagrams beside it, and other articles inside of it."
              action={<Button onClick={() => createArticle(navigate)}>New article</Button>}
            />
          )
        }
      />
    </div>
  );
}
