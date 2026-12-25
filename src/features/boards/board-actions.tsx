import { boardScope, selectNodesByBoard, transact, undoHandle, useEntities } from '@/data';
import {
  addConceptToBoard,
  createBoard,
  createConcept,
  createRelationship,
  deleteBoard,
  forceLayout,
  removeNodesFromBoard,
  setRelationshipsHidden,
  suggestNodeSize,
  updateBoard,
  updateBoardNodes,
  type Board,
  type BoardPatch,
  type Concept,
  type Id,
  type NodePatch,
  type NodePlacement,
} from '@/domain';
import { plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/preferences';
import { Input } from '@/shared/ui/Input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { openPopover } from '@/shared/ui/overlays';
import { toast } from '@/shared/ui/toast';

/** Changes to boards as a whole. */
export const boardActions = {
  update(id: Id, patch: BoardPatch, label: string): void {
    transact({ label, scope: boardScope(id) }, (tx) => updateBoard(tx, id, patch));
  },

  duplicate(board: Board): Board {
    const { name, description, topicIds, hiddenRelationshipIds } = board;
    const nodes = selectNodesByBoard(useEntities.getState()).get(board.id) ?? [];
    return transact({ label: 'Duplicate board' }, (tx) =>
      createBoard(
        tx,
        { name: `${name} (copy)`, description, topicIds, hiddenRelationshipIds },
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
    return transact({ label: 'Create board' }, (tx) => createBoard(tx, { name, topicIds }, layout));
  },

  remove(board: Board): void {
    transact({ label: 'Delete board' }, (tx) => deleteBoard(tx, board.id));
    toast({
      title: `Deleted board “${board.name}”`,
      description: 'Its concepts are still in Knowledge.',
      action: { label: 'Undo', onClick: undoHandle() },
    });
  },
};

export function openNewBoard(
  anchor: PopupAnchor,
  onCreated: (board: Board) => void,
  topicIds: readonly Id[] = [],
): void {
  openPopover(anchor, (close) => (
    <form
      className="p-2"
      onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get('name')).trim();
        if (!name) return;
        close();
        onCreated(transact({ label: 'Create board' }, (tx) => createBoard(tx, { name, topicIds })));
      }}
    >
      <Input
        name="name"
        aria-label="Board name"
        placeholder="Board name"
        autoFocus
        className="w-60"
      />
    </form>
  ));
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

/** Changes to what is on one board. All of them share the board's undo history. */
export function createNodeActions(boardId: Id) {
  const scope = boardScope(boardId);
  return {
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
        const concept = createConcept(tx, { title, topicIds: topicIds?.slice(0, 1) ?? [] });
        const node = addConceptToBoard(tx, boardId, concept.id, placeAt(title, center));
        if (connectFrom) {
          createRelationship(tx, { sourceId: connectFrom, targetId: concept.id, typeId });
        }
        return node?.id ?? null;
      });
    },

    /** Places existing concepts; those already on the board stay where they are. */
    place(
      items: readonly { conceptId: Id; center: { x: number; y: number } }[],
      connectFrom?: Id,
      typeId?: Id,
    ): Id[] {
      const label = items.length === 1 ? 'Add concept' : `Add ${items.length} concepts`;
      return transact({ label, scope }, (tx) =>
        items.flatMap(({ conceptId, center }) => {
          const title = tx.get('concepts', conceptId)?.title ?? '';
          const node = addConceptToBoard(tx, boardId, conceptId, placeAt(title, center));
          if (connectFrom) {
            createRelationship(tx, { sourceId: connectFrom, targetId: conceptId, typeId });
          }
          return node ? [node.id] : [];
        }),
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
        if (tx.get('boards', boardId)?.hiddenRelationshipIds.includes(relationship.id)) {
          setRelationshipsHidden(tx, boardId, [relationship.id], false);
        }
        return relationship.id;
      });
    },
  };
}
