import { boardScope, createNewConcept, transact, undoHandle, useEntities } from '@/data';
import {
  addConceptToBoard,
  arrangeBoard,
  createFrame,
  createRelationship,
  deleteFrames,
  pasteConcepts,
  putInFrame,
  removeNodesFromBoard,
  setRelationshipsHidden,
  suggestNodeSize,
  updateBoardNodes,
  updateFrames,
  type Arrangement,
  type BoardFrame,
  type CopiedConcepts,
  type FramePatch,
  type Id,
  type NodePatch,
  type NodePlacement,
  type PastedConcepts,
  type Tx,
} from '@/domain';
import { plural } from '@/shared/lib/format';
import { usePreferences } from '@/shared/preferences';
import { toast } from '@/shared/ui/toast';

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
    drop({ nodes, frames }: Moved, added: readonly PlacedConcept[] = [], mergeKey?: string): Id[] {
      const label = added.length > 0 ? addLabel(added) : moveLabel(nodes.length, frames.length);
      return transact({ label, scope, mergeKey }, (tx) => {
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

    update(patches: readonly NodePatch[], label: string): void {
      transact({ label, scope }, (tx) => updateBoardNodes(tx, boardId, patches));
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
