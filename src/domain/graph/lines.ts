import type { Id, Relationship } from '../entities';
import { createRelationship, updateRelationship } from '../operations/relationships';
import type { Adjacency } from '../queries/graph';
import type { Tx } from '../transaction';
import { setHidden } from './editing';
import { conceptNodes, conceptOfNode, findNode, type Graph, type GraphArrow } from './graph';

/** A line on a graph, with the nodes that it connects there. */
export interface ShownLine {
  relationship: Relationship;
  from: string;
  to: string;
}

/** Every line between the concepts on a drawing, each of them once. `nodes` says where each concept is. */
export function linesBetween(
  nodes: ReadonlyMap<Id, { readonly id: string }>,
  adjacency: Adjacency,
): ShownLine[] {
  return [...nodes].flatMap(([conceptId, { id: from }]) =>
    (adjacency.get(conceptId) ?? []).flatMap(({ relationship, otherId }) => {
      const to = nodes.get(otherId)?.id;
      // The other end has it as well.
      return to && relationship.sourceId === conceptId ? [{ relationship, from, to }] : [];
    }),
  );
}

/** What appears by itself. */
export function linesOn(graph: Graph, adjacency: Adjacency): ShownLine[] {
  const hidden = new Set(graph.hiddenLineIds);
  return linesBetween(conceptNodes(graph), adjacency).filter(
    ({ relationship: { id } }) => !hidden.has(id),
  );
}

/** What would appear if it was not hidden here. */
export function hiddenLinesOn(graph: Graph, adjacency: Adjacency): ShownLine[] {
  const hidden = new Set(graph.hiddenLineIds);
  return linesBetween(conceptNodes(graph), adjacency).filter(({ relationship: { id } }) =>
    hidden.has(id),
  );
}

/**
 * Every arrow whose ends are both concepts by now becomes a line, with its kind, words and note. Returns these lines, and changes the graph that it gets. An arrow to a concept
 * that does not exist, or from one to itself, stays as it is drawn.
 */
export function turnIntoLines(tx: Tx, graph: Graph): Relationship[] {
  const lines: Relationship[] = [];
  for (const arrow of graph.arrows.slice()) {
    const [from, to] = [findNode(graph, arrow.from), findNode(graph, arrow.to)];
    const [sourceId, targetId] = [from && conceptOfNode(from), to && conceptOfNode(to)];
    if (!sourceId || !targetId) continue;
    const line = lineFor(tx, arrow, sourceId, targetId);
    if (!line) continue;
    graph.arrows = graph.arrows.filter((one) => one !== arrow);
    setHidden(graph, [line.id], false);
    lines.push(line);
  }
  return lines;
}

function lineFor(
  tx: Tx,
  { text, typeId, note = '' }: GraphArrow,
  sourceId: Id,
  targetId: Id,
): Relationship | null {
  const line = createRelationship(tx, {
    sourceId,
    targetId,
    label: text,
    // Without a kind, it still points from one to the other, as he has drawn it.
    ...(typeId ? { typeId } : { directed: true }),
  });
  if (!line) return null;
  // They can be connected in this way already. What he has written here is not lost then.
  const before = line.note;
  const words = text.trim();
  const label = line.label || words;
  const added = [words === label ? '' : words, note.trim()].filter(
    (one) => one && !`\n${before}\n`.includes(`\n${one}\n`),
  );
  if (label === line.label && added.length === 0) return line;
  updateRelationship(tx, line.id, {
    label,
    note: [before, ...added].filter(Boolean).join('\n'),
  });
  return tx.get('relationships', line.id) ?? line;
}

/**
 * From now on, it is only text, with the words that it shows. So the lines to it can only be drawn here, and go on as arrows: nothing disappears that he has not deleted, and when
 * it becomes a concept again, they are lines again. Everywhere else, they stay as they are.
 */
export function takeOffConcept(
  graph: Graph,
  id: string,
  words: string,
  shown: readonly ShownLine[],
): void {
  const node = findNode(graph, id);
  if (!node) return;
  node.text = words;
  delete node.link;
  delete node.isNamed;
  for (const { relationship, from, to } of shown) {
    if (from !== id && to !== id) continue;
    const { label: text, typeId } = relationship;
    graph.arrows.push({ id: crypto.randomUUID(), from, to, text, typeId });
  }
}
