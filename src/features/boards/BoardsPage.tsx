import { Pencil, Tags, Trash2, Workflow } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { APP_SCOPE, selectNodesByBoard, useEntities } from '@/data';
import { filterBoards, linksToInherit, type Board } from '@/domain';
import { TableWorkspace, useTableView } from '@/features/table-views';
import { openInNewTab, routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { boardActions, boardMenu, chooseBoardTopics, openNewBoard } from './board-actions';
import { boardTableView, useBoardColumns, useBoardGroupings } from './board-table';
import { BoardFilters } from './BoardFilters';

export function BoardsPage() {
  useDocumentTitle('Boards');
  const navigate = useNavigate();
  const boards = useEntities((state) => state.boards);
  const nodesByBoard = useEntities(selectNodesByBoard);
  const view = useTableView(boardTableView);
  const { filter } = view;
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const columns = useBoardColumns({ renamingKey, onRenamed: () => setRenamingKey(null) });
  const groupings = useBoardGroupings();

  const rows = useMemo(
    () =>
      filterBoards(boards.values(), filter, (id) =>
        (nodesByBoard.get(id) ?? []).map(({ conceptId }) => conceptId),
      ),
    [boards, filter, nodesByBoard],
  );
  const visit = (board: Board) => void navigate(routes.board(board.id));

  return (
    <TableWorkspace
      noun="board"
      icon={Workflow}
      view={view}
      rows={rows}
      columns={columns}
      groupings={groupings}
      filters={<BoardFilters view={view} />}
      onOpen={visit}
      onCreate={(anchor) =>
        openNewBoard(
          anchor,
          visit,
          linksToInherit(filter.topicIds, filter.topicMatch, filter.advanced, 'topics'),
        )
      }
      // It is about the board that was clicked, also with others selected. Those have the bar above the table.
      getMenu={(_, anchor, key, board) => [
        { label: 'Open', icon: Workflow, onSelect: () => visit(board) },
        openInNewTab(routes.board(board.id)),
        {
          label: 'Rename',
          icon: Pencil,
          shortcut: SHORTCUTS.tableRename.keys,
          onSelect: () => setRenamingKey(key),
        },
        ...boardMenu(board, anchor, { scope: APP_SCOPE }),
      ]}
      rowKeys={{
        [SHORTCUTS.tableRename.keys]: (_, __, key) => setRenamingKey(key),
        [SHORTCUTS.tableTopics.keys]: ({ id }, cell) =>
          chooseBoardTopics(cell('topics'), id, APP_SCOPE),
      }}
      renderBulkActions={(ids) => (
        <>
          <Button
            size="sm"
            icon={Tags}
            onClick={(event) => boardActions.addTopics(event.currentTarget, ids)}
          >
            Add topics
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => boardActions.removeAll(ids)}
          >
            Delete
          </Button>
        </>
      )}
      emptyDescription="A board arranges concepts visually. Concepts can be on many boards."
    />
  );
}
