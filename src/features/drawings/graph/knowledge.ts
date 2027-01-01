import {
  changeGraph,
  conceptOfNode,
  linesOn,
  writeGraph,
  wordsOnGraph,
  type ColorName,
  type Concept,
  type Graph,
  type GraphNode,
  type Id,
  type Relationship,
  type RelationshipType,
  type ShownLine,
} from '@/domain';
import { spread } from '@/shared/lib/spread-arrows';
import { adjacencyOf } from '../adjacency';
import type { DrawingDraft } from '../engine';

/** What a graph shows of the knowledge. The store of the app is one, and what strangers get is another one. */
export interface Knowledge {
  concepts: ReadonlyMap<Id, Pick<Concept, 'title'>>;
  relationships: ReadonlyMap<Id, Relationship>;
  relationshipTypes: ReadonlyMap<Id, RelationshipType>;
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
  linesOn(graph, adjacencyOf(knowledge.relationships));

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

/** Everything between the nodes. */
export function arrowsOn(graph: Graph, knowledge: Knowledge): ShownArrow[] {
  const { relationshipTypes } = knowledge;
  const there = new Set(graph.nodes.map(({ id }) => id));
  const all = [
    ...linesNow(graph, knowledge).map(({ relationship, from, to }) => {
      const type = relationshipTypes.get(relationship.typeId);
      const { id, label, directed } = relationship;
      return {
        id,
        from,
        to,
        words: label || (type?.name ?? 'related to'),
        isOwnWords: label !== '',
        color: type?.color ?? ('gray' as const),
        isDrawn: false,
        isDirected: directed,
        note: relationship.note,
      };
    }),
    ...graph.arrows
      .filter(({ from, to }) => there.has(from) && there.has(to))
      .map(({ id, from, to, text, typeId, note = '' }) => {
        const type = relationshipTypes.get(typeId ?? '');
        return {
          id,
          from,
          to,
          words: text || (type?.name ?? ''),
          isOwnWords: text !== '',
          color: type?.color ?? ('gray' as const),
          isDrawn: true,
          isDirected: true,
          note,
        };
      }),
  ];
  return spread(all);
}
