import {
  conceptOfNode,
  hiddenLinesOn,
  linesOn,
  readGraph,
  type Adjacency,
  type Box,
  type DrawingContent,
  type Graph,
  type GraphNode,
  type Id,
  type RelationshipType,
  type ShownLine,
} from '@/domain';
import type { DrawnElement } from '../schema';
import { inReadingOrder, namesOf, section, tellArrow, tellThing, type TitleOf } from '../telling';

const placeOf = ({ x, y, width, height }: Box) => ({ x, y, width, height });

/** Without the lines between its concepts, because they belong to no drawing. */
export function describeGraph({ scene }: DrawingContent): DrawnElement[] {
  const { nodes, arrows, frames } = readGraph(scene);
  return [
    ...frames.map(({ title, ...frame }): DrawnElement => ({
      id: frame.id,
      kind: 'frame',
      ...(title && { words: title }),
      ...placeOf(frame),
    })),
    ...nodes.map((node): DrawnElement => {
      const linkTo = conceptOfNode(node);
      return {
        id: node.id,
        kind: 'node',
        ...(node.text && { words: node.text }),
        ...(node.note && { note: node.note }),
        ...(node.frameId && { inside: node.frameId }),
        ...(linkTo && { linkTo }),
        ...placeOf(node),
      };
    }),
    ...arrows.map(({ id, from, to, text, note }): DrawnElement => ({
      ...{ id, kind: 'arrow', from, to },
      ...(text && { words: text }),
      ...(note && { note }),
    })),
  ];
}

interface Knowledge {
  titleOf: TitleOf;
  adjacency: Adjacency;
  kindOf: (typeId: Id) => Pick<RelationshipType, 'name'> | undefined;
}

/** What is on it, how its concepts are connected, and what is only drawn. */
export function tellGraph({ scene }: DrawingContent, knowledge: Knowledge): string[] {
  const graph = readGraph(scene);
  const { titleOf, adjacency, kindOf } = knowledge;
  const nodes = inReadingOrder(graph.nodes).map((node) => ({
    ...node,
    words: wordsOf(node, titleOf),
  }));
  const names = namesOf(nodes);
  const nameOf = (id: string) => names.get(id) ?? 'something that is gone';
  const tell = (shown: typeof nodes) =>
    shown.map((node) => tellThing({ ...node, conceptId: conceptOfNode(node) }, titleOf));
  const tellLine = ({ relationship, from, to }: ShownLine) => {
    const { label, typeId, directed, note } = relationship;
    const kind = kindOf(typeId)?.name ?? 'related to';
    return tellArrow({
      ...{ from: nameOf(from), to: nameOf(to), sign: directed ? '→' : '—' },
      ...{ words: label || kind, note, more: label ? [`of the kind "${kind}"`] : [] },
    });
  };
  const frameIds = new Set(graph.frames.map(({ id }) => id));
  const free = nodes.filter(({ frameId }) => !frameId || !frameIds.has(frameId));
  return [
    `This is a knowledge graph with ${graph.nodes.length} nodes, told from top to bottom. What has an id after its words is a concept.`,
    ...inReadingOrder(graph.frames).flatMap(({ id, title }) =>
      section(
        `In the frame "${title || 'without a name'}":`,
        tell(nodes.filter(({ frameId }) => frameId === id)),
      ),
    ),
    ...section(graph.frames.length > 0 ? 'In no frame:' : 'Nodes:', tell(free)),
    ...section(
      'Lines between its concepts. They are the same wherever these two are:',
      linesOn(graph, adjacency).map(tellLine),
    ),
    ...section(
      'Arrows that are only drawn here, because one end is no concept:',
      tellArrows(graph, nameOf, kindOf),
    ),
    ...section(
      'Lines between its concepts that the user has hidden here:',
      hiddenLinesOn(graph, adjacency).map(tellLine),
    ),
  ];
}

/** As the app shows it: what nobody has given words of its own is called like its concept. */
function wordsOf(node: GraphNode, titleOf: TitleOf): string {
  const conceptId = conceptOfNode(node);
  return (node.isNamed && conceptId && titleOf(conceptId)) || node.text;
}

const tellArrows = (
  { arrows }: Graph,
  nameOf: (id: string) => string,
  kindOf: Knowledge['kindOf'],
): string[] =>
  arrows.map(({ from, to, text, typeId, note }) =>
    tellArrow({
      ...{ from: nameOf(from), to: nameOf(to), note },
      words: text || (typeId && kindOf(typeId)?.name) || '',
    }),
  );
