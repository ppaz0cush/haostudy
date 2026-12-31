import { Network, PenTool, Workflow } from 'lucide-react';
import { Link } from 'react-router';
import { APP_SCOPE, selectNodesByBoard, useEntities } from '@/data';
import { drawingOf, updateBoard, type Board, type BoardView } from '@/domain';
import {
  choiceDefaultEntry,
  dateColumns,
  PRIORITY_CHOICES,
  PriorityBadge,
} from '@/features/knowledge';
import { createTableViewStore, storeForEach } from '@/features/table-views';
import { useSubpageColumn, useSubpageGrouping } from '@/features/subpages';
import { topicDefaultEntry, TopicTags, useTopicGrouping } from '@/features/topics';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { choiceGrouping, compareChoices } from '@/shared/ui/choices';
import { CELL_TEXT, type DataTableColumn, type TableGrouping } from '@/shared/ui/data-table';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { boardActions, chooseBoardTopics } from './board-actions';

export const boardTableView = createTableViewStore<BoardView>('boards');

/** The boards on a page in Boards. */
export const subpageBoardTableView = storeForEach((subpageId) =>
  createTableViewStore<BoardView>('boards', { subpageId }),
);

interface ColumnOptions {
  /** One place in the table, because the same board can be in several groups. */
  renamingKey: string | null;
  onRenamed: () => void;
}

/** Changes made here use APP_SCOPE, because Ctrl+Z only knows the general history on this page. */
export function useBoardColumns({
  renamingKey,
  onRenamed,
}: ColumnOptions): DataTableColumn<Board>[] {
  const nodesByBoard = useEntities(selectNodesByBoard);
  const subpageColumn = useSubpageColumn<Board>('boards', APP_SCOPE);
  const nodeCount = (board: Board) => nodesByBoard.get(board.id)?.length ?? 0;

  return [
    {
      id: 'name',
      header: 'Board',
      width: 280,
      grow: true,
      hideable: false,
      text: ({ name }) => name,
      compare: (a, b) => a.name.localeCompare(b.name),
      render: (board, key) =>
        key === renamingKey ? (
          <InlineEdit
            label="Board name"
            value={board.name}
            required
            autoFocus
            onCommit={(name) => boardActions.update(board.id, { name }, 'Rename board', APP_SCOPE)}
            onDone={onRenamed}
          />
        ) : (
          <>
            <BoardIcon board={board} />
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
      isEmpty: ({ topicIds }) => topicIds.length === 0,
      render: (board) => <TopicTags ids={board.topicIds} />,
      edit: (board, anchor) => chooseBoardTopics(anchor, board.id, APP_SCOPE),
      defaultEntry: (anchor) => topicDefaultEntry('boards', anchor),
    },
    ...subpageColumn,
    {
      id: 'priority',
      header: 'Priority',
      width: 98,
      compare: (a, b) => compareChoices(PRIORITY_CHOICES, a.priority, b.priority),
      render: (board) => <PriorityBadge priority={board.priority} />,
      edit: (board, anchor) =>
        boardActions.choosePriority(anchor, [board.id], board.priority, APP_SCOPE),
      defaultEntry: choiceDefaultEntry('boards', 'priority', PRIORITY_CHOICES),
    },
    {
      id: 'concepts',
      header: 'Concepts',
      width: 84,
      align: 'end',
      descendingFirst: true,
      compare: (a, b) => nodeCount(a) - nodeCount(b),
      isEmpty: (board) => nodeCount(board) === 0,
      needsHeader: true,
      // On a drawing there are none, which is nothing that is missing.
      render: (board) => (drawingOf(board) ? '' : nodeCount(board)),
    },
    ...dateColumns<Board>('boards'),
  ];
}

function BoardIcon({ board }: { board: Board }) {
  const [Icon, name] =
    drawingOf(board) === null
      ? ([Workflow, 'Knowledge graph'] as const)
      : board.isMindmap
        ? ([Network, 'Mindmap'] as const)
        : ([PenTool, 'Drawing'] as const);
  return <Icon size={14} role="img" aria-label={name} className="shrink-0 text-fg-faint" />;
}

export const useBoardGroupings = (): TableGrouping<Board>[] => [
  useTopicGrouping<Board>('boards'),
  useSubpageGrouping<Board>('boards'),
  choiceGrouping(
    { id: 'priority', label: 'Priority' },
    PRIORITY_CHOICES,
    ({ priority }) => priority,
    (tx, ids, priority) => {
      for (const id of ids) updateBoard(tx, id, { priority });
    },
  ),
];
