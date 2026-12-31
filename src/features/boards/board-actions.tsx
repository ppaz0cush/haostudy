import { CalendarClock, CopyPlus, Flag, History, Tags, Text, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  APP_SCOPE,
  boardScope,
  copyDrawing,
  createNewBoard,
  selectFramesByBoard,
  selectNodesByBoard,
  transact,
  undoHandle,
  useEntities,
} from '@/data';
import {
  suggestNodeSize,
  addConceptToBoard,
  createBoard,
  createFrame,
  deleteBoard,
  drawingOf,
  forceLayout,
  frameOf,
  updateBoard,
  type Board,
  type BoardPatch,
  type Concept,
  type Id,
} from '@/domain';
import { createEmptyDrawing, createMindmap } from '@/features/drawings';
import { openHistory } from '@/features/history';
import { openDatesEditor, PRIORITY_CHOICES } from '@/features/knowledge';
import { choosePagesEntry } from '@/features/subpages';
import { addToAll, openTopicPicker } from '@/features/topics';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { textIn } from '@/shared/lib/form-text';
import { plural, reasonOf } from '@/shared/lib/format';
import { live, NOTHING_CHOSEN } from '@/shared/lib/live';
import { choiceEntries } from '@/shared/ui/choices';
import { Segmented } from '@/shared/ui/controls';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { LineInput } from '@/shared/ui/Input';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';
import { openBoardDeletion } from './delete-boards';

const NONE: readonly Id[] = [];

/** Changes to boards as a whole. */
export const boardActions = {
  update(id: Id, patch: BoardPatch, label: string, scope = boardScope(id)): void {
    transact({ label, scope }, (tx) => updateBoard(tx, id, patch));
  },

  /** What is drawn on it is copied as well, so the two are independent. What it leads to is not. */
  async duplicate(board: Board): Promise<Board> {
    const { name, description, topicIds, subpageIds, priority, hiddenRelationshipIds, isMindmap } =
      board;
    const state = useEntities.getState();
    const nodes = selectNodesByBoard(state).get(board.id) ?? [];
    const frames = selectFramesByBoard(state).get(board.id) ?? [];
    const drawingId = drawingOf(board);
    const drawingIds = drawingId ? [await copyDrawing(drawingId)] : [];
    return transact({ label: 'Duplicate board' }, (tx) => {
      const copy = createBoard(tx, {
        name: `${name} (copy)`,
        description,
        topicIds,
        subpageIds,
        priority,
        hiddenRelationshipIds,
        drawingIds,
        isMindmap,
      });
      const copies = new Map(frames.map((frame) => [frame.id, createFrame(tx, copy.id, frame)]));
      for (const node of nodes) {
        const frame = frameOf(node, state.boardFrames);
        const frameId = (frame && copies.get(frame.id)?.id) ?? null;
        addConceptToBoard(tx, copy.id, node.conceptId, { ...node, frameId });
      }
      return copy;
    });
  },

  /** Creates a board for a topic with its concepts, arranged by how they are connected. */
  createFromConcepts(name: string, topicIds: readonly Id[], concepts: readonly Concept[]): Board {
    const ids = new Set(concepts.map(({ id }) => id));
    const layout = forceLayout(
      concepts.map(({ id, title }) => ({ id, ...suggestNodeSize(title) })),
      [...useEntities.getState().relationships.values()]
        .filter(({ sourceId, targetId }) => ids.has(sourceId) && ids.has(targetId))
        .map(({ sourceId, targetId }) => ({ source: sourceId, target: targetId })),
    );
    return transact({ label: 'Create board' }, (tx) =>
      createNewBoard(tx, { name, topicIds }, layout),
    );
  },

  remove(board: Board): void {
    transact({ label: 'Delete board' }, (tx) => deleteBoard(tx, board.id));
    toast({
      title: `Deleted board “${board.name}”`,
      description: 'It is in the trash. Its concepts are still in Knowledge.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  removeAll(ids: readonly Id[]): void {
    const subject = plural(ids.length, 'board');
    transact({ label: `Delete ${subject}` }, (tx) => {
      for (const id of ids) deleteBoard(tx, id);
    });
    toast({
      title: `Deleted ${subject}`,
      description: `${ids.length === 1 ? 'It is' : 'They are'} in the trash. The concepts are still in Knowledge.`,
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },

  /** Without a scope, for one board on its own page: its own undo history. */
  choosePriority(
    anchor: PopupAnchor,
    ids: readonly Id[],
    current?: Board['priority'],
    scope?: string,
  ): void {
    openMenu(anchor, priorityEntries(ids, current, scope));
  },

  /** Adds the topics that are chosen to all of these boards. */
  addTopics(anchor: PopupAnchor, ids: readonly Id[]): void {
    openTopicPicker(
      anchor,
      NOTHING_CHOSEN,
      addToAll(ids, {
        what: 'topic',
        noun: 'board',
        linksOf: (tx, id) => tx.get('boards', id)?.topicIds,
        setLinks: (tx, id, topicIds) => updateBoard(tx, id, { topicIds }),
      }),
    );
  },
};

const priorityEntries = (
  ids: readonly Id[],
  current?: Board['priority'],
  scope = ids.length === 1 ? boardScope(ids[0]!) : APP_SCOPE,
) =>
  choiceEntries(PRIORITY_CHOICES, current, (priority) => {
    transact({ label: 'Set priority', scope }, (tx) => {
      for (const id of ids) updateBoard(tx, id, { priority });
    });
    if (ids.length > 1) {
      toast({
        title: `Set priority for ${plural(ids.length, 'board')}`,
        action: { label: 'Undo', onClick: undoHandle(scope) },
      });
    }
  });

export const chooseBoardTopics = (anchor: PopupAnchor, boardId: Id, scope?: string) =>
  openTopicPicker(
    anchor,
    live(useEntities, (state) => state.boards.get(boardId)?.topicIds ?? NONE),
    (topicIds) => boardActions.update(boardId, { topicIds }, 'Set board topics', scope),
  );

interface DescriptionEditorProps {
  boardId: Id;
  scope?: string;
  onDone: () => void;
}

function DescriptionEditor({ boardId, scope, onDone }: DescriptionEditorProps) {
  const board = useEntities((state) => state.boards.get(boardId));
  if (!board) return null;
  return (
    <div className="w-88 px-3 py-2">
      <InlineEdit
        label="Board description"
        placeholder="Description"
        value={board.description}
        wrap
        autoFocus
        onCommit={(description) =>
          boardActions.update(boardId, { description }, 'Edit board description', scope)
        }
        onDone={onDone}
        className="max-h-[calc(5lh+0.25rem)] min-h-12 py-0.5"
      />
    </div>
  );
}

const openDescriptionEditor = (anchor: PopupAnchor, boardId: Id, scope?: string) =>
  openPopover(anchor, (close) => (
    <DescriptionEditor boardId={boardId} scope={scope} onDone={close} />
  ));

/** What can be done to a board as a whole, in the list of boards and on the board itself. */
export const boardMenu = (
  board: Board,
  anchor: PopupAnchor,
  options: {
    /** The undo history for changes to the board. Without it, that of the board. */
    scope?: string;
    onDuplicated?: (copy: Board) => void;
    onDeleted?: () => void;
  } = {},
): MenuEntry[] => [
  {
    label: 'Edit description…',
    icon: Text,
    onSelect: () => openDescriptionEditor(anchor, board.id, options.scope),
  },
  {
    type: 'submenu',
    label: 'Priority',
    icon: Flag,
    items: priorityEntries([board.id], board.priority, options.scope),
  },
  {
    label: 'Topics…',
    icon: Tags,
    onSelect: () => chooseBoardTopics(anchor, board.id, options.scope),
  },
  choosePagesEntry('boards', [board.id], anchor, options.scope ?? boardScope(board.id)),
  {
    label: 'Change dates…',
    icon: CalendarClock,
    onSelect: () => openDatesEditor(anchor, 'boards', board.id),
  },
  {
    label: 'Duplicate board',
    icon: CopyPlus,
    onSelect: () => {
      boardActions.duplicate(board).then(
        (copy) => options.onDuplicated?.(copy),
        (error: unknown) =>
          toast({ title: 'The board could not be copied', description: reasonOf(error) }),
      );
    },
  },
  ...(drawingOf(board)
    ? [
        {
          label: 'Version history…',
          icon: History,
          onSelect: () => openHistory({ collection: 'boards', id: board.id }),
        },
      ]
    : []),
  { type: 'separator' },
  {
    label: 'Delete board',
    icon: Trash2,
    danger: true,
    onSelect: () => {
      boardActions.remove(board);
      options.onDeleted?.();
    },
  },
  {
    label: 'Delete board and its concepts…',
    icon: Trash2,
    danger: true,
    onSelect: () => openBoardDeletion([board.id], options.onDeleted),
  },
];

type NewBoardLinks = Pick<BoardPatch, 'topicIds' | 'subpageIds'>;

export function openNewBoard(
  anchor: PopupAnchor,
  onCreated: (board: Board) => void,
  links: NewBoardLinks = {},
): void {
  openPopover(anchor, (close) => (
    <NewBoardForm
      links={links}
      onCreated={(board) => {
        close();
        onCreated(board);
      }}
    />
  ));
}

const BOARD_TYPES = [
  { value: 'graph', label: 'Knowledge graph' },
  { value: 'mindmap', label: 'Mindmap' },
  { value: 'drawing', label: 'Drawing' },
] as const;
const ABOUT = {
  graph: 'Concepts, and the connections between them.',
  mindmap: HAS_QUESTIONS
    ? 'Branches that arrange themselves. Any of them can lead to a concept or question.'
    : 'Branches that arrange themselves. Any of them can lead to a concept.',
  drawing: HAS_QUESTIONS
    ? 'Shapes, words and arrows. Any of them can open a concept or question.'
    : 'Shapes, words and arrows. Any of them can open a concept.',
};

function NewBoardForm({
  links: { topicIds = [], subpageIds = [] },
  onCreated,
}: {
  links: NewBoardLinks;
  onCreated: (board: Board) => void;
}) {
  const [type, setType] = useState<keyof typeof ABOUT>('graph');
  return (
    <form
      className="flex w-80 flex-col gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const name = textIn(event.currentTarget, 'name');
        if (!name) return;
        const isMindmap = type === 'mindmap';
        const drawingIds = isMindmap
          ? [createMindmap(name)]
          : type === 'drawing'
            ? [createEmptyDrawing()]
            : [];
        onCreated(
          transact({ label: 'Create board' }, (tx) =>
            createNewBoard(tx, {
              name,
              topicIds,
              subpageIds: subpageIds.filter((id) => tx.get('subpages', id)),
              drawingIds,
              isMindmap,
            }),
          ),
        );
      }}
    >
      <LineInput name="name" aria-label="Board name" placeholder="Board name" autoFocus />
      <Segmented label="Kind of board" value={type} options={BOARD_TYPES} onValueChange={setType} />
      <p className="px-1 text-xs text-fg-muted">{ABOUT[type]}</p>
    </form>
  );
}
