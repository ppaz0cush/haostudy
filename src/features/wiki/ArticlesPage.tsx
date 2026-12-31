import { BookText, CalendarPlus, Clock, Tags, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useEntities, useWiki } from '@/data';
import { withoutTemplates, type ArticleFilter, type Subpage } from '@/domain';
import {
  EMPTY_SUBPAGE,
  SubpageButtons,
  subpageActions,
  SubpageFrame,
  takeOffEntries,
} from '@/features/subpages';
import { TableWorkspace, useTableView, type TableView } from '@/features/table-views';
import { TopicPicker } from '@/features/topics';
import { routes } from '@/navigation';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { DateFilterButton } from '@/shared/ui/DateFilterButton';
import { FilterButton } from '@/shared/ui/FilterButton';
import { SearchInput } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';
import { chooseTags, deleteArticles } from './article-actions';
import { articleMenu } from './article-menu';
import { filterArticles, useArticleColumns, useArticleGroupings } from './article-table';
import { articleTableView, SCOPE, subpageArticleTableView } from './article-table-store';
import { openNewArticle } from './template-actions';

/** Everything in the Wiki, or what is on a page that the user has put into it. */
export function ArticlesPage() {
  return (
    <SubpageFrame scope={SCOPE}>{(subpage) => <ArticleTable subpage={subpage} />}</SubpageFrame>
  );
}

function ArticleTable({ subpage }: { subpage: Subpage | undefined }) {
  const subpageId = subpage?.id;
  const navigate = useNavigate();
  const articles = useWiki((state) => state.articles);
  const view = useTableView(subpageId ? subpageArticleTableView(subpageId) : articleTableView);
  const { filter } = view;
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const columns = useArticleColumns({ renamingKey, onRenamed: () => setRenamingKey(null) });
  const groupings = useArticleGroupings();
  const rows = useMemo(() => {
    const all = [...withoutTemplates(articles).values()];
    const listed = subpageId ? all.filter((one) => one.subpageIds.includes(subpageId)) : all;
    return filterArticles(listed, filter);
  }, [articles, filter, subpageId]);

  return (
    <TableWorkspace
      noun="wiki"
      icon={BookText}
      view={view}
      rows={rows}
      columns={columns}
      groupings={groupings}
      filters={<ArticleFilters view={view} />}
      onOpen={({ id }) => void navigate(routes.article(id))}
      onCreate={(anchor) => openNewArticle(anchor, navigate, subpageId ? [subpageId] : [])}
      // It is about the one that was clicked, also with others selected. Those have the bar above the table.
      getMenu={(_, anchor, key, article) => [
        ...articleMenu(article, { navigate, anchor, onRename: () => setRenamingKey(key) }),
        ...takeOffEntries([article.id], subpage),
      ]}
      rowKeys={{
        [SHORTCUTS.tableRename.keys]: (_, __, key) => setRenamingKey(key),
        [SHORTCUTS.tableTopics.keys]: ({ id }, cell) => chooseTags(cell('tags'), id),
        [SHORTCUTS.tableSubpages.keys]: ({ id }, cell) =>
          subpageActions.choose(SCOPE, cell('subpages'), [id]),
      }}
      renderBulkActions={(ids) => (
        <>
          <SubpageButtons scope={SCOPE} ids={ids} subpage={subpage} />
          <Button size="sm" variant="danger" icon={Trash2} onClick={() => deleteArticles(ids)}>
            Delete
          </Button>
        </>
      )}
      emptyTitle={subpage && EMPTY_SUBPAGE.title}
      emptyDescription={
        subpage
          ? EMPTY_SUBPAGE.describe('wiki', 'Wiki')
          : 'A wiki has a text, and diagrams with layers beside it.'
      }
    />
  );
}

function ArticleFilters({ view }: { view: TableView<ArticleFilter> }) {
  const { filter, setFilter, liveFilter } = view;
  const topics = useEntities((state) => state.topics);
  const search = useRef<HTMLInputElement>(null);
  useShortcut(SHORTCUTS.tableFilter.keys, () => search.current?.select());
  return (
    <>
      <SearchInput
        ref={search}
        value={filter.text}
        onValueChange={(text) => setFilter({ text })}
        placeholder="Filter by title"
        aria-label="Filter wikis"
        className="w-64"
      />
      <FilterButton
        icon={Tags}
        label="Tags"
        summary={filter.topicIds.flatMap((id) => topics.get(id)?.name ?? []).join(', ')}
        onOpen={(anchor) =>
          openPopover(anchor, () => (
            <TopicPicker
              value={liveFilter('topicIds')}
              onChange={(topicIds) => setFilter({ topicIds })}
              canCreate={false}
            />
          ))
        }
        onClear={() => setFilter({ topicIds: [] })}
      />
      <DateFilterButton
        icon={Clock}
        label="Modified"
        value={liveFilter('modified')}
        onChange={(modified) => setFilter({ modified })}
      />
      <DateFilterButton
        icon={CalendarPlus}
        label="Created"
        value={liveFilter('created')}
        onChange={(created) => setFilter({ created })}
      />
    </>
  );
}
