import { Pencil, Plus, Workflow } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { tableLayoutSchema } from '@/contract';
import { APP_SCOPE, selectNodesByBoard, useEntities } from '@/data';
import { containsWords, queryWords, type Board, type Id, type TableLayout } from '@/domain';
import { dateColumns } from '@/features/knowledge';
import { TopicTags } from '@/features/topics';
import { openInNewTab, routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { cn } from '@/shared/lib/cn';
import { createPersistedStore, inParts } from '@/shared/lib/persisted-store';
import { keyOf, SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import {
  arrangeRows,
  CELL_TEXT,
  DataTable,
  DEFAULT_TABLE_LAYOUT,
  type DataTableColumn,
  type DataTableHandle,
  useTableKeys,
} from '@/shared/ui/data-table';
import { EmptyState } from '@/shared/ui/feedback';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { SearchInput } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { PageHeader } from '@/shared/ui/PageHeader';
import { boardActions, boardMenu, chooseBoardTopics, openNewBoard } from './board-actions';

const useBoardsTable = createPersistedStore('table-boards', {
  layout: inParts<TableLayout>(tableLayoutSchema.shape, {
    ...DEFAULT_TABLE_LAYOUT,
    sorting: [{ id: 'updated', desc: true }],
  }),
});

const NO_SELECTION: ReadonlySet<Id> = new Set();

/** Changes made here use APP_SCOPE, because Ctrl+Z only knows the general history on this page. */
export function BoardsPage() {
  useDocumentTitle('Boards');
  const navigate = useNavigate();
  const boards = useEntities((state) => state.boards);
  const nodesByBoard = useEntities(selectNodesByBoard);
  const { layout } = useBoardsTable();
  const [query, setQuery] = useState('');
  const [renamingId, setRenamingId] = useState<Id | null>(null);
  const [selection, setSelection] = useState(NO_SELECTION);
  const table = useRef<DataTableHandle>(null);
  const goToTable = useTableKeys(table);
  const nodeCount = (board: Board) => nodesByBoard.get(board.id)?.length ?? 0;

  const columns: DataTableColumn<Board>[] = [
    {
      id: 'name',
      header: 'Board',
      width: 280,
      grow: true,
      hideable: false,
      text: ({ name }) => name,
      compare: (a, b) => a.name.localeCompare(b.name),
      render: (board) =>
        board.id === renamingId ? (
          <InlineEdit
            label="Board name"
            value={board.name}
            required
            autoFocus
            onCommit={(name) => boardActions.update(board.id, { name }, 'Rename board', APP_SCOPE)}
            onDone={() => setRenamingId(null)}
          />
        ) : (
          <>
            <Workflow size={14} aria-hidden className="shrink-0 text-fg-faint" />
            <Link
              to={routes.board(board.id)}
              onClick={(event) => event.stopPropagation()}
              title={board.name}
              className={cn(CELL_TEXT, 'font-medium hover:underline')}
            >
              {board.name}
            </Link>
          </>
        ),
    },
    {
      id: 'description',
      header: 'Description',
      width: 320,
      grow: true,
      text: ({ description }) => description,
      render: ({ description }) => (
        <span title={description} className={cn(CELL_TEXT, 'text-fg-muted')}>
          {description}
        </span>
      ),
    },
    {
      id: 'topics',
      header: 'Topics',
      width: 240,
      render: (board) => <TopicTags ids={board.topicIds} />,
      edit: (board, anchor) => chooseBoardTopics(anchor, board.id, APP_SCOPE),
    },
    {
      id: 'concepts',
      header: 'Concepts',
      width: 84,
      align: 'end',
      descendingFirst: true,
      compare: (a, b) => nodeCount(a) - nodeCount(b),
      render: nodeCount,
    },
    ...dateColumns<Board>('boards'),
  ];

  const words = queryWords(query);
  const rows = [...boards.values()].filter((board) =>
    containsWords(`${board.name} ${board.description}`, words),
  );
  const visit = (board: Board) => void navigate(routes.board(board.id));
  const create = (anchor: PopupAnchor) => openNewBoard(anchor, visit);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Boards"
        meta={String(boards.size)}
        actions={
          <>
            <SearchInput
              value={query}
              onValueChange={setQuery}
              onKeyDown={goToTable}
              placeholder="Filter boards"
              aria-label="Filter boards"
              className="w-52"
            />
            <Button
              variant="primary"
              size="sm"
              icon={Plus}
              onClick={(event) => create(event.currentTarget)}
            >
              New board
            </Button>
          </>
        }
      />
      <DataTable<Board>
        ref={table}
        label="Boards"
        rows={arrangeRows(rows, columns, layout)}
        columns={columns}
        layout={layout}
        onLayoutChange={(patch) =>
          useBoardsTable.setState((state) => ({ layout: { ...state.layout, ...patch } }))
        }
        onOpen={visit}
        selection={selection}
        onSelectionChange={setSelection}
        getMenu={(board, anchor) => [
          { label: 'Open', icon: Workflow, onSelect: () => visit(board) },
          openInNewTab(routes.board(board.id)),
          {
            label: 'Rename',
            icon: Pencil,
            shortcut: SHORTCUTS.tableRename.keys,
            onSelect: () => setRenamingId(board.id),
          },
          ...boardMenu(board, anchor, { scope: APP_SCOPE }),
        ]}
        onRowKey={(event, board) => {
          if (keyOf(event.nativeEvent) !== SHORTCUTS.tableRename.keys) return;
          event.preventDefault();
          setRenamingId(board.id);
        }}
        scrollKey="boards"
        empty={
          <EmptyState
            icon={Workflow}
            title={query ? 'No board matches' : 'No boards yet'}
            description={
              query
                ? undefined
                : 'A board arranges concepts visually. Concepts can be on many boards.'
            }
            className="py-20"
          />
        }
      />
    </div>
  );
}
