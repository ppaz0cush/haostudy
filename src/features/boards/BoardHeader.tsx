import {
  Ellipsis,
  Frame,
  Hand,
  MousePointer2,
  Plus,
  Redo2,
  Search,
  Undo2,
  Waypoints,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { Board, Id } from '@/domain';
import { PriorityBadge } from '@/features/knowledge';
import { SubpageTags } from '@/features/subpages';
import { TopicTags } from '@/features/topics';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { ValueButton } from '@/shared/ui/Property';
import { boardActions, boardMenu } from './board-actions';
import { redoOnBoard, undoOnBoard, useBoardHistory } from './board-history';
import { arrangeMenu, hiddenConnectionsMenu, type BoardCommands } from './board-menus';

interface BoardHeaderProps {
  board: Board;
  heading?: ReactNode;
  conceptCount: number;
  connectionCount: number;
  commands: Pick<BoardCommands, 'arrange'>;
  onAdd: () => void;
  onAddFrame: () => void;
  onFind: () => void;
}

export function BoardHeader({
  board,
  heading,
  conceptCount,
  connectionCount,
  commands,
  onAdd,
  onAddFrame,
  onFind,
}: BoardHeaderProps) {
  const navigate = useNavigate();
  const tool = usePreferences((state) => state.boardTool);
  const arrange = arrangeMenu(commands);

  return (
    <PageHeader
      title={heading ?? <BoardName board={board} />}
      meta={
        <span className="flex items-center gap-2">
          {!heading && <BoardTags board={board} />}
          <span>
            {plural(conceptCount, 'concept')}
            <span className="@max-4xl:hidden">, {plural(connectionCount, 'connection')}</span>
          </span>
        </span>
      }
      actions={
        <>
          <UndoButtons boardId={board.id} />
          <span className="mx-1 h-4 w-px bg-line" />
          <IconButton
            icon={Hand}
            label="Drag to move the canvas"
            shortcut={SHORTCUTS.boardHand.keys}
            active={tool === 'hand'}
            onClick={() => setPreferences({ boardTool: 'hand' })}
          />
          <IconButton
            icon={MousePointer2}
            label="Drag to select"
            shortcut={SHORTCUTS.boardSelect.keys}
            active={tool === 'select'}
            onClick={() => setPreferences({ boardTool: 'select' })}
          />
          <span className="mx-1 h-4 w-px bg-line" />
          <IconButton
            icon={Search}
            label="Find on board"
            shortcut={SHORTCUTS.boardFind.keys}
            onClick={onFind}
          />
          <IconButton
            icon={Frame}
            label="Add frame"
            shortcut={SHORTCUTS.boardFrame.keys}
            onClick={onAddFrame}
          />
          <IconButton
            icon={Waypoints}
            label="Arrange"
            onClick={(event) =>
              arrange.type === 'submenu' && openMenu(event.currentTarget, arrange.items)
            }
          />
          <IconButton
            icon={Ellipsis}
            label="Board actions"
            onClick={({ currentTarget: anchor }) =>
              openMenu(anchor, [
                ...hiddenConnectionsMenu(board),
                ...boardMenu(board, anchor, {
                  onDuplicated: (copy) => void navigate(routes.board(copy.id)),
                  onDeleted: () => void navigate(routes.boards),
                }),
              ])
            }
          />
          <Button variant="primary" size="sm" icon={Plus} onClick={onAdd}>
            Add concept
          </Button>
        </>
      }
    />
  );
}

export function BoardName({ board }: { board: Board }) {
  return (
    <div className="w-auto max-w-80 min-w-24">
      <InlineEdit
        label="Board name"
        value={board.name}
        required
        onCommit={(name) => boardActions.update(board.id, { name }, 'Rename board')}
        className="text-lg font-semibold"
      />
    </div>
  );
}

export function BoardTags({ board }: { board: Board }) {
  return (
    <>
      <span className="flex gap-1 overflow-hidden @max-5xl:hidden">
        <TopicTags ids={board.topicIds} linked />
        <SubpageTags ids={board.subpageIds} linked />
      </span>
      <ValueButton
        label="Priority"
        onOpen={(anchor) => boardActions.choosePriority(anchor, [board.id], board.priority)}
      >
        <PriorityBadge priority={board.priority} />
      </ValueButton>
    </>
  );
}

export function UndoButtons({ boardId }: { boardId: Id }) {
  const { undoLabel, redoLabel } = useBoardHistory(boardId);
  return (
    <>
      <IconButton
        icon={Undo2}
        label={undoLabel ? `Undo: ${undoLabel}` : 'Undo'}
        shortcut={SHORTCUTS.undo.keys}
        disabled={!undoLabel}
        onClick={() => undoOnBoard(boardId)}
      />
      <IconButton
        icon={Redo2}
        label={redoLabel ? `Redo: ${redoLabel}` : 'Redo'}
        shortcut={SHORTCUTS.redo.keys}
        disabled={!redoLabel}
        onClick={() => redoOnBoard(boardId)}
      />
    </>
  );
}
