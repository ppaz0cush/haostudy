import {
  CalendarClock,
  Ellipsis,
  Hand,
  MousePointer2,
  Plus,
  Redo2,
  Search,
  Tags,
  Trash2,
  Undo2,
  Waypoints,
  CopyPlus,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useEntities } from '@/data';
import type { Board, Id } from '@/domain';
import { openDatesEditor } from '@/features/knowledge';
import { openTopicPicker, TopicTags } from '@/features/topics';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { live } from '@/shared/lib/live';
import { setPreferences, usePreferences } from '@/shared/preferences';
import { SHORTCUTS } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { boardActions } from './board-actions';
import { redoOnBoard, undoOnBoard, useBoardHistory } from './board-history';
import { arrangeMenu, hiddenConnectionsMenu, type BoardCommands } from './board-menus';

interface BoardHeaderProps {
  board: Board;
  heading?: ReactNode;
  conceptCount: number;
  connectionCount: number;
  commands: Pick<BoardCommands, 'arrange'>;
  onAdd: () => void;
  onFind: () => void;
}

const NONE: readonly Id[] = [];

export function BoardHeader({
  board,
  heading,
  conceptCount,
  connectionCount,
  commands,
  onAdd,
  onFind,
}: BoardHeaderProps) {
  const navigate = useNavigate();
  const { undoLabel, redoLabel } = useBoardHistory(board.id);
  const tool = usePreferences((state) => state.boardTool);
  const arrange = arrangeMenu(commands);

  return (
    <PageHeader
      title={
        heading ?? (
          <div className="w-auto max-w-80 min-w-24">
            <InlineEdit
              label="Board name"
              value={board.name}
              required
              onCommit={(name) => boardActions.update(board.id, { name }, 'Rename board')}
              className="text-lg font-semibold"
            />
          </div>
        )
      }
      meta={
        <span className="flex items-center gap-2">
          {!heading && (
            <span className="flex gap-1 @max-5xl:hidden">
              <TopicTags ids={board.topicIds} linked />
            </span>
          )}
          {plural(conceptCount, 'concept')}, {plural(connectionCount, 'connection')}
        </span>
      }
      actions={
        <>
          <IconButton
            icon={Undo2}
            label={undoLabel ? `Undo: ${undoLabel}` : 'Undo'}
            shortcut={SHORTCUTS.undo.keys}
            disabled={!undoLabel}
            onClick={() => undoOnBoard(board.id)}
          />
          <IconButton
            icon={Redo2}
            label={redoLabel ? `Redo: ${redoLabel}` : 'Redo'}
            shortcut={SHORTCUTS.redo.keys}
            disabled={!redoLabel}
            onClick={() => redoOnBoard(board.id)}
          />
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
            icon={Waypoints}
            label="Arrange"
            onClick={(event) =>
              arrange.type === 'submenu' && openMenu(event.currentTarget, arrange.items)
            }
          />
          <IconButton
            icon={Ellipsis}
            label="Board actions"
            onClick={(event) => {
              const anchor = event.currentTarget;
              openMenu(anchor, [
                ...hiddenConnectionsMenu(board),
                {
                  label: 'Topics…',
                  icon: Tags,
                  onSelect: () =>
                    openTopicPicker(
                      anchor,
                      live(useEntities, (state) => state.boards.get(board.id)?.topicIds ?? NONE),
                      (topicIds) => boardActions.update(board.id, { topicIds }, 'Set board topics'),
                    ),
                },
                {
                  label: 'Change dates…',
                  icon: CalendarClock,
                  onSelect: () => openDatesEditor(anchor, 'boards', board.id),
                },
                {
                  label: 'Duplicate board',
                  icon: CopyPlus,
                  onSelect: () => void navigate(routes.board(boardActions.duplicate(board).id)),
                },
                { type: 'separator' },
                {
                  label: 'Delete board',
                  icon: Trash2,
                  danger: true,
                  onSelect: () => {
                    boardActions.remove(board);
                    void navigate(routes.boards);
                  },
                },
              ]);
            }}
          />
          <Button variant="primary" size="sm" icon={Plus} onClick={onAdd}>
            Add concept
          </Button>
        </>
      }
    />
  );
}
