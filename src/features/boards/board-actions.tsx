import { CalendarClock, CopyPlus, Flag, History, Tags, Text, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  APP_SCOPE,
  boardScope,
  copyDrawing,
  createNewBoard,
  createNewConcept,
  selectNodesByBoard,
  transact,
  undoHandle,
  useEntities,
} from '@/data';
import {
  addConceptToBoard,
  createBoard,
  createRelationship,
  deleteBoard,
  drawingOf,
  forceLayout,
  pasteConcepts,
  removeNodesFromBoard,
  setRelationshipsHidden,
  suggestNodeSize,
  updateBoard,
  updateBoardNodes,
  type Board,
  type BoardPatch,
  type Concept,
  type CopiedConcepts,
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
    const nodes = selectNodesByBoard(useEntities.getState()).get(board.id) ?? [];
    const drawingId = drawingOf(board);
    const drawingIds = drawingId ? [await copyDrawing(drawingId)] : [];
    return transact({ label: 'Duplicate board' }, (tx) =>
      createBoard(
        tx,
        {
          name: `${name} (copy)`,
          description,
          topicIds,
          subpageIds,
          priority,
          hiddenRelationshipIds,
          drawingIds,
        },
        new Map(nodes.map((node) => [node.conceptId, node])),
      ),
    );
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
  drawing: 'Shapes, words and arrows. Any of them can open a concept or question.',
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

    /** Moves what was dragged, and places the suggestions among it. It was one gesture, so it is one step. */
    drop(moved: readonly NodePatch[], added: readonly PlacedConcept[]): Id[] {
      const moveLabel = moved.length === 1 ? 'Move concept' : 'Move concepts';
      return transact({ label: added.length > 0 ? addLabel(added) : moveLabel, scope }, (tx) => {
        updateBoardNodes(tx, boardId, moved);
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

    remove(nodeIds: readonly Id[]): void {
      if (nodeIds.length === 0) return;
      const { boardNodes, concepts } = useEntities.getState();
      const title = concepts.get(boardNodes.get(nodeIds[0]!)?.conceptId ?? '')?.title;
      transact({ label: 'Remove from board', scope }, (tx) =>
        removeNodesFromBoard(tx, boardId, nodeIds),
      );
      toast({
        title:
          nodeIds.length === 1
            ? `Removed “${title}” from this board`
            : `Removed ${plural(nodeIds.length, 'concept')} from this board`,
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
