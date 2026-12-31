import { Pencil, Tags, Trash2, Workflow } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { APP_SCOPE, selectNodesByBoard, useEntities } from '@/data';
import { filterBoards, linksToInherit, type Board, type Subpage } from '@/domain';
import {
  EMPTY_SUBPAGE,
  SubpageButtons,
  SubpageFrame,
  subpageActions,
  takeOffEntries,
} from '@/features/subpages';
import { TableWorkspace, useTableView } from '@/features/table-views';
import { openInNewTab, routes } from '@/navigation';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { boardActions, boardMenu, chooseBoardTopics, openNewBoard } from './board-actions';
import {
  boardTableView,
  subpageBoardTableView,
  useBoardColumns,
  useBoardGroupings,
} from './board-table';
import { BoardFilters } from './BoardFilters';
import { openBoardDeletion } from './delete-boards';
import { DeleteBoardsDialog } from './DeleteBoardsDialog';

/** All boards, or those on a page that the user has put into Boards. */
export function BoardsPage() {
  return (
    <>
      <SubpageFrame scope="boards">{(subpage) => <BoardTable subpage={subpage} />}</SubpageFrame>
      <DeleteBoardsDialog />
    </>
  );
}

function BoardTable({ subpage }: { subpage: Subpage | undefined }) {
  const subpageId = subpage?.id;
  const navigate = useNavigate();
  const boards = useEntities((state) => state.boards);
  const nodesByBoard = useEntities(selectNodesByBoard);
  const view = useTableView(subpageId ? subpageBoardTableView(subpageId) : boardTableView);
  const { filter } = view;
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const columns = useBoardColumns({ renamingKey, onRenamed: () => setRenamingKey(null) });
  const groupings = useBoardGroupings();

  const rows = useMemo(
    () =>
      filterBoards(
        subpageId
          ? [...boards.values()].filter(({ subpageIds }) => subpageIds.includes(subpageId))
          : boards.values(),
        filter,
        (id) => (nodesByBoard.get(id) ?? []).map(({ conceptId }) => conceptId),
      ),
    [boards, filter, nodesByBoard, subpageId],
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
        openNewBoard(anchor, visit, {
          topicIds: linksToInherit(filter.topicIds, filter.topicMatch, filter.advanced, 'topics'),
          subpageIds: subpageId ? [subpageId] : [],
        })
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
        ...takeOffEntries([board.id], subpage),
      ]}
      rowKeys={{
        [SHORTCUTS.tableRename.keys]: (_, __, key) => setRenamingKey(key),
        [SHORTCUTS.tableSubpages.keys]: ({ id }, cell) =>
          subpageActions.choose('boards', cell('subpages'), [id], APP_SCOPE),
        [SHORTCUTS.tableTopics.keys]: ({ id }, cell) =>
          chooseBoardTopics(cell('topics'), id, APP_SCOPE),
        [SHORTCUTS.tablePriority.keys]: ({ id, priority }, cell) =>
          boardActions.choosePriority(cell('priority'), [id], priority, APP_SCOPE),
      }}
      renderBulkActions={(ids) => (
        <>
          <Button
            size="sm"
            onClick={(event) =>
              boardActions.choosePriority(event.currentTarget, ids, undefined, APP_SCOPE)
            }
          >
            Priority
          </Button>
          <Button
            size="sm"
            icon={Tags}
            onClick={(event) => boardActions.addTopics(event.currentTarget, ids)}
          >
            Add topics
          </Button>
          <SubpageButtons scope="boards" ids={ids} subpage={subpage} />
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => boardActions.removeAll(ids)}
          >
            Delete
          </Button>
          <Button size="sm" variant="danger" icon={Trash2} onClick={() => openBoardDeletion(ids)}>
            Delete with concepts…
          </Button>
        </>
      )}
      emptyTitle={subpage && EMPTY_SUBPAGE.title}
      emptyDescription={
        subpage
          ? EMPTY_SUBPAGE.describe('board', 'Boards')
          : 'A board arranges concepts visually, or is a drawing whose shapes open them.'
      }
    />
  );
}
