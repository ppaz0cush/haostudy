import { CalendarClock, CopyPlus, Flag, History, Tags, Text, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  APP_SCOPE,
  boardScope,
  copyDrawing,
  createNewBoard,
  createNewConcept,
  selectFramesByBoard,
  selectNodesByBoard,
  transact,
  undoHandle,
  useEntities,
} from '@/data';
import {
  addConceptToBoard,
  arrangeBoard,
  createBoard,
  createFrame,
  createRelationship,
  deleteBoard,
  deleteFrames,
  drawingOf,
  forceLayout,
  frameOf,
  pasteConcepts,
  putInFrame,
  removeNodesFromBoard,
  setRelationshipsHidden,
  suggestNodeSize,
  updateBoard,
  updateBoardNodes,
  updateFrames,
  type Arrangement,
  type Board,
  type BoardFrame,
  type BoardPatch,
  type Concept,
  type CopiedConcepts,
  type FramePatch,
  type Id,
  type NodePatch,
  type NodePlacement,
  type PastedConcepts,
  type Tx,
} from '@/domain';
import { createEmptyDrawing } from '@/features/drawings';
import { openHistory } from '@/features/history';
import { openDatesEditor, PRIORITY_CHOICES } from '@/features/knowledge';
import { choosePagesEntry } from '@/features/subpages';
import { openTopicPicker } from '@/features/topics';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { textIn } from '@/shared/lib/form-text';
import { plural, reasonOf } from '@/shared/lib/format';
import { live } from '@/shared/lib/live';
import { usePreferences } from '@/shared/preferences';
import { choiceEntries } from '@/shared/ui/choices';
import { Segmented } from '@/shared/ui/controls';
import { InlineEdit } from '@/shared/ui/InlineEdit';
import { LineInput } from '@/shared/ui/Input';
import type { MenuEntry, PopupAnchor } from '@/shared/ui/menu-types';
import { openMenu, openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

const NONE: readonly Id[] = [];

/** Changes to boards as a whole. */
export const boardActions = {
  update(id: Id, patch: BoardPatch, label: string, scope = boardScope(id)): void {
    transact({ label, scope }, (tx) => updateBoard(tx, id, patch));
  },

  /** What is drawn on it is copied as well, so the two are independent. What it leads to is not. */
  async duplicate(board: Board): Promise<Board> {
    const { name, description, topicIds, subpageIds, priority, hiddenRelationshipIds } = board;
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
    openTopicPicker(anchor, { get: () => NONE, subscribe: () => () => {} }, (added) => {
      transact({ label: 'Add topic' }, (tx) => {
        for (const id of ids) {
          const topicIds = tx.get('boards', id)?.topicIds ?? NONE;
          updateBoard(tx, id, { topicIds: [...new Set([...topicIds, ...added])] });
        }
      });
      toast({
        title: `Added topic to ${plural(ids.length, 'board')}`,
        action: { label: 'Undo', onClick: undoHandle() },
      });
    });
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
  { value: 'drawing', label: 'Drawing' },
] as const;
const ABOUT = {
  graph: 'Concepts, and the connections between them.',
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
      className="flex w-72 flex-col gap-2 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const name = textIn(event.currentTarget, 'name');
        if (!name) return;
        const drawingIds = type === 'drawing' ? [createEmptyDrawing()] : [];
        onCreated(
          transact({ label: 'Create board' }, (tx) =>
            createNewBoard(tx, {
              name,
              topicIds,
              subpageIds: subpageIds.filter((id) => tx.get('subpages', id)),
              drawingIds,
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

/** Where a new node goes, given its center. */
const placeAt = (title: string, center: { x: number; y: number }): NodePlacement => {
  const size = suggestNodeSize(title);
  return {
    ...size,
    x: Math.round(center.x - size.width / 2),
    y: Math.round(center.y - size.height / 2),
    shape: usePreferences.getState().newNodeShape,
  };
};

const addLabel = ({ length }: readonly PlacedConcept[]) =>
  length === 1 ? 'Add concept' : `Add ${length} concepts`;

type FrameBox = Pick<BoardFrame, 'x' | 'y' | 'width' | 'height'>;

/** What was moved on a board. What is in one of the frames is not among the nodes, because it goes along. */
interface Moved {
  nodes: readonly NodePatch[];
  frames: readonly FramePatch[];
}

/** For example "3 concepts and 1 frame". */
export const sayBoth = (nodes: number, frames: number): string =>
  [
    ...(nodes > 0 ? [plural(nodes, 'concept')] : []),
    ...(frames > 0 ? [plural(frames, 'frame')] : []),
  ].join(' and ');

const moveLabel = (nodes: number, frames: number): string => {
  if (frames === 0) return nodes === 1 ? 'Move concept' : 'Move concepts';
  return nodes === 0 && frames === 1 ? 'Move frame' : 'Move selection';
};

interface PlacedConcept {
  conceptId: Id;
  center: { x: number; y: number };
}

/** Changes to what is on one board. All of them share the board's undo history. */
export function createNodeActions(boardId: Id) {
  const scope = boardScope(boardId);
  /** Returns the node of the concept, which stays where it is when it is on the board already. */
  const placeWithin = (tx: Tx, { conceptId, center }: PlacedConcept): Id | null => {
    const title = tx.get('concepts', conceptId)?.title ?? '';
    return addConceptToBoard(tx, boardId, conceptId, placeAt(title, center))?.id ?? null;
  };
  return {
    placeWithin,
    /** Creates a concept in the board's topics and places it, optionally connected to another. */
    create(
      title: string,
      center: { x: number; y: number },
      connectFrom?: Id,
      typeId?: Id,
    ): Id | null {
      return transact({ label: `Add “${title}”`, scope }, (tx) => {
        const topicIds = connectFrom
          ? tx.get('concepts', connectFrom)?.topicIds
          : tx.get('boards', boardId)?.topicIds;
        const concept = createNewConcept(tx, { title, topicIds: topicIds?.slice(0, 1) ?? [] });
        const node = addConceptToBoard(tx, boardId, concept.id, placeAt(title, center));
        if (connectFrom) {
          createRelationship(tx, { sourceId: connectFrom, targetId: concept.id, typeId });
        }
        return node?.id ?? null;
      });
    },

    /** Places existing concepts; those already on the board stay where they are. */
    place(items: readonly PlacedConcept[], connectFrom?: Id, typeId?: Id): Id[] {
      return transact({ label: addLabel(items), scope }, (tx) =>
        items.flatMap((item) => {
          const nodeId = placeWithin(tx, item);
          if (connectFrom) {
            createRelationship(tx, { sourceId: connectFrom, targetId: item.conceptId, typeId });
          }
          return nodeId ?? [];
        }),
      );
    },

    /**
     * Moves what was dragged, and places the suggestions among it. It was one gesture, so it is one step. The frames go first,
     * because a concept belongs to the one where it is dropped.
     */
    drop(
      { nodes, frames }: Moved,
      added: readonly PlacedConcept[] = [],
      { label, mergeKey }: { label?: string; mergeKey?: string } = {},
    ): Id[] {
      const usual = added.length > 0 ? addLabel(added) : moveLabel(nodes.length, frames.length);
      return transact({ label: label ?? usual, scope, mergeKey }, (tx) => {
        updateFrames(tx, boardId, frames);
        updateBoardNodes(tx, boardId, nodes);
        return added.flatMap((item) => placeWithin(tx, item) ?? []);
      });
    },

    /** Places what was copied, here or on another board, around this point. */
    paste(
      copied: CopiedConcepts,
      center: { x: number; y: number },
      suggestions: Parameters<typeof pasteConcepts>[4],
    ): PastedConcepts {
      const label =
        copied.nodes.length === 1 ? 'Paste concept' : `Paste ${copied.nodes.length} concepts`;
      return transact({ label, scope }, (tx) =>
        pasteConcepts(tx, boardId, copied, center, suggestions),
      );
    },

    update(patches: readonly NodePatch[], label: string, mergeKey?: string): void {
      transact({ label, scope, mergeKey }, (tx) => updateBoardNodes(tx, boardId, patches));
    },

    arrange(arrangement: Arrangement): void {
      transact({ label: 'Arrange concepts', scope }, (tx) =>
        arrangeBoard(tx, boardId, arrangement),
      );
    },

    /** With these nodes, and with everything else that is inside. */
    addFrame(box: FrameBox, nodeIds: readonly Id[]): Id | null {
      const look = { title: 'Frame', color: 'gray' as const, ...box };
      return transact(
        { label: 'Add frame', scope },
        (tx) => createFrame(tx, boardId, look, nodeIds)?.id ?? null,
      );
    },

    updateFrames(patches: readonly FramePatch[], label: string): void {
      transact({ label, scope }, (tx) => updateFrames(tx, boardId, patches));
    },

    putInFrame(nodeIds: readonly Id[], frameId: Id | null): void {
      transact({ label: frameId ? 'Put into frame' : 'Take out of frame', scope }, (tx) =>
        putInFrame(tx, boardId, frameId, nodeIds),
      );
    },

    /** What is in a frame stays on the board, unless it is removed as well. */
    remove(nodeIds: readonly Id[], frameIds: readonly Id[] = []): void {
      const { boardNodes, boardFrames, concepts } = useEntities.getState();
      if (nodeIds.length === 0) {
        if (frameIds.length === 0) return;
        const frame = boardFrames.get(frameIds[0]!)?.title;
        transact({ label: 'Remove frame', scope }, (tx) => deleteFrames(tx, boardId, frameIds));
        toast({
          title:
            frameIds.length === 1
              ? `Removed the frame “${frame}”`
              : `Removed ${plural(frameIds.length, 'frame')}`,
          description: 'The concepts in it are still on the board.',
          action: { label: 'Undo', onClick: undoHandle(scope) },
        });
        return;
      }
      const title = concepts.get(boardNodes.get(nodeIds[0]!)?.conceptId ?? '')?.title;
      transact({ label: 'Remove from board', scope }, (tx) => {
        removeNodesFromBoard(tx, boardId, nodeIds);
        deleteFrames(tx, boardId, frameIds);
      });
      toast({
        title:
          nodeIds.length === 1 && frameIds.length === 0
            ? `Removed “${title}” from this board`
            : `Removed ${sayBoth(nodeIds.length, frameIds.length)} from this board`,
        description: 'The knowledge itself was kept.',
        action: { label: 'Undo', onClick: undoHandle(scope) },
      });
    },

    /** A connection that exists already is returned, and shown again if it is hidden here. */
    connect(sourceId: Id, targetId: Id, typeId: Id): Id | null {
      return transact({ label: 'Connect concepts', scope }, (tx) => {
        const relationship = createRelationship(tx, { sourceId, targetId, typeId });
        if (!relationship) return null;
        setRelationshipsHidden(tx, boardId, [relationship.id], false);
        return relationship.id;
      });
    },
  };
}
