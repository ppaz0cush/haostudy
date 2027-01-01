import { selectAdjacency, useEntities, type EntityState } from '@/data';
import {
  changeGraph,
  conceptOfNode,
  linesOn,
  noteOfLine,
  writeGraph,
  wordsOnGraph,
  type ColorName,
  type Graph,
  type GraphNode,
  type Id,
  type ShownLine,
} from '@/domain';
import { bendFor } from '@/shared/lib/edge-geometry';
import type { DrawingDraft } from '../engine';

/** What a graph shows of the knowledge. */
export type Knowledge = Pick<EntityState, 'concepts' | 'relationships' | 'relationshipTypes'>;

export function useKnowledge(): Knowledge {
  const concepts = useEntities((state) => state.concepts);
  const relationships = useEntities((state) => state.relationships);
  const relationshipTypes = useEntities((state) => state.relationshipTypes);
  return { concepts, relationships, relationshipTypes };
}

/** What a node is called. The last title that was known stays when its concept is gone. */
export const wordsOf = (node: GraphNode, { concepts }: Pick<Knowledge, 'concepts'>): string =>
  (node.isNamed && concepts.get(conceptOfNode(node) ?? '')?.title) || node.text;

/** The concept of a node, as long as it exists. */
export const existingConcept = (
  node: Pick<GraphNode, 'link'>,
  { concepts }: Pick<Knowledge, 'concepts'>,
): Id | null => {
  const id = conceptOfNode(node);
  return id && concepts.has(id) ? id : null;
};

export const linesNow = (graph: Graph, knowledge: Knowledge): ShownLine[] =>
  linesOn(graph, selectAdjacency(knowledge));

/** For what is stored: backups and the search do not look anything up. */
export function toDraft(graph: Graph, knowledge: Knowledge): DrawingDraft {
  const present = changeGraph(graph, ({ nodes }) => {
    for (const node of nodes) node.text = wordsOf(node, knowledge);
  });
  return {
    formatVersion: 1,
    scene: writeGraph(present),
    plainText: wordsOnGraph(present),
    fileIds: [],
    readFile: () => null,
  };
}

/** An arrow as it is drawn: a line between two concepts, or one that is only on this graph. */
export interface ShownArrow {
  id: string;
  from: string;
  to: string;
  words: string;
  /** Whether he has written them himself, instead of choosing a kind. */
  isOwnWords: boolean;
  color: ColorName;
  /** Only drawn, and so dashed. */
  isDrawn: boolean;
  isDirected: boolean;
  note: string;
  bend: number;
}

/** Everything between the nodes. What goes between the same two is spread, so that it stays apart. */
export function arrowsOn(graph: Graph, knowledge: Knowledge): ShownArrow[] {
  const { relationshipTypes } = knowledge;
  const there = new Set(graph.nodes.map(({ id }) => id));
  const all = [
    ...linesNow(graph, knowledge).map(({ relationship, from, to }) => {
      const type = relationshipTypes.get(relationship.typeId);
      const { id, label, directed } = relationship;
      return {
        ...{ id, from, to, words: label || (type?.name ?? 'related to'), isOwnWords: label !== '' },
        ...{ color: type?.color ?? ('gray' as const), isDrawn: false, isDirected: directed },
        note: noteOfLine(relationship),
      };
    }),
    ...graph.arrows
      .filter(({ from, to }) => there.has(from) && there.has(to))
      .map(({ id, from, to, text, typeId, note = '' }) => {
        const type = relationshipTypes.get(typeId ?? '');
        return {
          ...{ id, from, to, words: text || (type?.name ?? ''), isOwnWords: text !== '' },
          ...{ color: type?.color ?? ('gray' as const), isDrawn: true, isDirected: true, note },
        };
      }),
  ];
  const pairOf = ({ from, to }: { from: string; to: string }) => [from, to].toSorted().join(' ');
  const pairs = Map.groupBy(all, pairOf);
  return all.map((arrow) => {
    const pair = pairs.get(pairOf(arrow))!;
    // The bend is counted from the direction in which it is drawn, so it is mirrored for the other one.
    const mirrored = arrow.from > arrow.to ? -1 : 1;
    return { ...arrow, bend: bendFor(pair.indexOf(arrow), pair.length) * mirrored };
  });
}
