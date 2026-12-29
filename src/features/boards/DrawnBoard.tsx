import { Ellipsis } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { transact, useEntities } from '@/data';
import { updateBoard, type Board, type Id } from '@/domain';
import {
  DrawingOnPage,
  type DrawingHandle,
  type DrawingMode,
  type DrawnSelection,
} from '@/features/drawings';
import { linkTarget, routes, useFollowLink } from '@/navigation';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { IconButton } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { boardMenu } from './board-actions';
import { redoOnBoard, undoOnBoard } from './board-history';
import { useViewports } from './board-viewports';
import { BoardName, BoardTags, UndoButtons } from './BoardHeader';
import { LinkBar } from './LinkBar';
import { openLinkPicker } from './link-picker';

/** Drawing counts as changing the board; once a minute is precise enough. */
const TOUCH_INTERVAL = 60_000;

/** A board that is a drawing: shapes, words and arrows, which can lead to concepts and questions. */
export function DrawnBoard({
  board,
  drawingId,
  heading,
  focusConceptId = null,
}: {
  board: Board;
  drawingId: Id;
  /** The concept or question that brought the user here. */
  focusConceptId?: Id | null;
  heading?: ReactNode;
}) {
  const canvas = useRef<DrawingHandle>(null);
  const area = useRef<HTMLDivElement>(null);
  const follow = useFollowLink();
  const [view] = useState(() => useViewports.getState().byBoard[board.id]);
  // While the canvas has the focus and is being drawn on, it keeps these keys for itself.
  useShortcut(SHORTCUTS.undo.keys, () => undoOnBoard(board.id));
  useShortcut([SHORTCUTS.redo.keys, 'mod+y'], () => redoOnBoard(board.id));

  const open = (link: string, elementId: string | undefined, event = NO_KEYS) => {
    follow(link, event);
    if (elementId && linkTarget(link)) canvas.current?.reveal(elementId);
  };
  const setLink = ({ ids }: DrawnSelection, link: string | null) => {
    canvas.current?.setLink(ids, link);
    canvas.current?.focus();
  };
  const choose = (selection: DrawnSelection) => {
    const { left = 0, top = 0 } = area.current?.getBoundingClientRect() ?? {};
    const { box } = selection;
    openLinkPicker(
      { x: left + Math.max(8, box.left), y: top + Math.max(8, box.bottom + 8) },
      board,
      selection.words,
      {
        onChosen: (link) => setLink(selection, link),
        onCreated: (link) => {
          canvas.current?.setLink(selection.ids, link);
          open(link, selection.ids[0]);
        },
      },
    );
  };

  return (
    <div ref={area} className="flex min-h-0 flex-1 flex-col">
      <DrawingOnPage
        key={drawingId}
        id={drawingId}
        view={view}
        onView={(next) =>
          useViewports.setState(({ byBoard }) => ({ byBoard: { ...byBoard, [board.id]: next } }))
        }
        nameOfLink={nameOfLink}
        focusId={focusConceptId}
        onLink={(link, event, elementId) => open(link, elementId, event)}
        onLinkKey={choose}
        onDrawn={() => {
          if (Date.now() - Date.parse(board.updatedAt) < TOUCH_INTERVAL) return;
          transact({ label: 'Draw', undoable: false }, (tx) => updateBoard(tx, board.id, {}));
        }}
        handle={canvas}
        renderHeader={(mode) => <Header board={board} heading={heading} mode={mode} />}
        renderSelection={(selection) => (
          <LinkBar
            board={board}
            selection={selection}
            onLink={(link) => setLink(selection, link)}
            onCreated={(link) => {
              canvas.current?.setLink(selection.ids, link);
              open(link, selection.ids[0]);
            }}
            onOpen={(link) => open(link, selection.ids[0])}
            onChoose={() => choose(selection)}
          />
        )}
      />
    </div>
  );
}

const NO_KEYS = { ctrlKey: false, metaKey: false };

/** The title of what a link leads to; null for an address outside of the app. */
function nameOfLink(link: string): string | null {
  const target = linkTarget(link);
  if (!target) return null;
  const { concepts, questions } = useEntities.getState();
  const { title } =
    (target.type === 'concept' ? concepts.get(target.id) : questions.get(target.id)) ?? {};
  return title ?? `This ${target.type} no longer exists`;
}

function Header({
  board,
  heading,
  mode,
}: {
  board: Board;
  heading: ReactNode;
  mode: DrawingMode | null;
}) {
  const navigate = useNavigate();
  return (
    <PageHeader
      title={heading ?? <BoardName board={board} />}
      meta={
        <span className="flex items-center gap-2">
          {!heading && <BoardTags board={board} />}
          Drawing
        </span>
      }
      actions={
        <>
          {/* The canvas has a history of its own, with buttons at its lower edge. */}
          {!mode?.isEditing && (
            <>
              <UndoButtons boardId={board.id} />
              <span className="mx-1 h-4 w-px bg-line" />
            </>
          )}
          <IconButton
            icon={Ellipsis}
            label="Board actions"
            onClick={({ currentTarget: anchor }) =>
              openMenu(
                anchor,
                boardMenu(board, anchor, {
                  onDuplicated: (copy) => void navigate(routes.board(copy.id)),
                  onDeleted: () => void navigate(routes.boards),
                }),
              )
            }
          />
          {mode && (
            <Segmented
              label="Mode"
              value={mode.isEditing || mode.isChanging ? 'edit' : 'view'}
              options={MODES}
              onValueChange={(value) => mode.setEditing(value === 'edit')}
            />
          )}
        </>
      }
    />
  );
}

const MODES = [
  { value: 'view', label: 'View' },
  { value: 'edit', label: 'Edit' },
] as const;
