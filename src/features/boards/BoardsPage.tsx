import { CopyPlus, ExternalLink, Pencil, Plus, Tags, Trash2, Workflow } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { selectNodesByBoard, useEntities } from '@/data';
import { containsWords, queryWords, type Board, type Id } from '@/domain';
import { openTopicPicker, TopicTags } from '@/features/topics';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { formatDateTime, formatRelative } from '@/shared/lib/format';
import { live } from '@/shared/lib/live';
import { createPersistedStore } from '@/shared/lib/persisted-store';
import { Button } from '@/shared/ui/Button';
import {
  arrangeRows,
  DataTable,
  DEFAULT_TABLE_LAYOUT,
  type DataTableColumn,
} from '@/shared/ui/data-table';
import { EmptyState } from '@/shared/ui/feedback';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { SearchInput } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { PageHeader } from '@/shared/ui/PageHeader';
import { boardActions, openNewBoard } from './board-actions';

const useBoardsTable = createPersistedStore('table-boards', {
  layout: { ...DEFAULT_TABLE_LAYOUT, sorting: [{ id: 'updated', desc: true }] },
});

const NONE: readonly Id[] = [];
const NO_SELECTION: ReadonlySet<Id> = new Set();

const chooseTopics = (anchor: PopupAnchor, boardId: Id) =>
  openTopicPicker(
    anchor,
    live(useEntities, (state) => state.boards.get(boardId)?.topicIds ?? NONE),
    (topicIds) => boardActions.update(boardId, { topicIds }, 'Set board topics'),
  );

export function BoardsPage() {
  useDocumentTitle('Boards');
  const navigate = useNavigate();
  const boards = useEntities((state) => state.boards);
  const nodesByBoard = useEntities(selectNodesByBoard);
  const { layout } = useBoardsTable();
  const [query, setQuery] = useState('');
  const [renamingId, setRenamingId] = useState<Id | null>(null);
  const [selection, setSelection] = useState(NO_SELECTION);
  const nodeCount = (board: Board) => nodesByBoard.get(board.id)?.length ?? 0;

  const columns: DataTableColumn<Board>[] = [
    {
      id: 'name',
      header: 'Board',
      width: 280,
      grow: true,
      hideable: false,
      compare: (a, b) => a.name.localeCompare(b.name),
      render: (board) =>
        board.id === renamingId ? (
          <InlineEdit
            label="Board name"
            value={board.name}
            required
            autoFocus
            onCommit={(name) => boardActions.update(board.id, { name }, 'Rename board')}
            onDone={() => setRenamingId(null)}
          />
        ) : (
          <>
            <Workflow size={14} aria-hidden className="shrink-0 text-fg-faint" />
            <Link
              to={routes.board(board.id)}
              onClick={(event) => event.stopPropagation()}
              className="truncate font-medium hover:underline"
            >
              {board.name}
            </Link>
          </>
        ),
    },
    {
      id: 'description',
      header: 'Description',
      width: 380,
      grow: true,
      render: (board) => <span className="truncate text-fg-muted">{board.description}</span>,
    },
    {
      id: 'topics',
      header: 'Topics',
      width: 280,
      render: (board) => <TopicTags ids={board.topicIds} />,
      edit: (board, anchor) => chooseTopics(anchor, board.id),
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
    {
      id: 'updated',
      header: 'Modified',
      width: 100,
      descendingFirst: true,
      compare: (a, b) => a.updatedAt.localeCompare(b.updatedAt),
      render: (board) => (
        <span title={formatDateTime(board.updatedAt)} className="text-fg-muted">
          {formatRelative(board.updatedAt)}
        </span>
      ),
    },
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
        getMenu={([board], anchor) =>
          board
            ? [
                { label: 'Open', icon: Workflow, onSelect: () => visit(board) },
                {
                  label: 'Open in new tab',
                  icon: ExternalLink,
                  onSelect: () => window.open(routes.board(board.id), '_blank'),
                },
                {
                  label: 'Rename',
                  icon: Pencil,
                  shortcut: 'f2',
                  onSelect: () => setRenamingId(board.id),
                },
                { label: 'Topics…', icon: Tags, onSelect: () => chooseTopics(anchor, board.id) },
                {
                  label: 'Duplicate',
                  icon: CopyPlus,
                  onSelect: () => boardActions.duplicate(board),
                },
                { type: 'separator' },
                {
                  label: 'Delete board',
                  icon: Trash2,
                  danger: true,
                  onSelect: () => boardActions.remove(board),
                },
              ]
            : []
        }
        onRowKey={(event, board) => {
          if (event.key !== 'F2') return;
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
