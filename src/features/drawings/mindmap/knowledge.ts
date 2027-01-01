import { selectAdjacency, useEntities, type EntityState } from '@/data';
import {
  branchesIn,
  conceptBranches,
  conceptOfLink,
  connectionPhrase,
  type Branch,
  type ColorName,
  type Id,
  type LineStyle,
  type Mindmap,
} from '@/domain';
import { measure } from '../text-lines';
import type { Look } from './layout';

/** What a mindmap shows of the knowledge. */
export type Knowledge = Pick<
  EntityState,
  'concepts' | 'topics' | 'relationships' | 'relationshipTypes'
>;

export function useKnowledge(): Knowledge {
  const concepts = useEntities((state) => state.concepts);
  const topics = useEntities((state) => state.topics);
  const relationships = useEntities((state) => state.relationships);
  const relationshipTypes = useEntities((state) => state.relationshipTypes);
  return { concepts, topics, relationships, relationshipTypes };
}

/** What a branch leads to. Its title is null when it does not exist any more. */
export interface Target {
  id: Id;
  title: string | null;
  tone: ColorName;
}

export function targetOf(
  { link }: Pick<Branch, 'link'>,
  { concepts, topics }: Knowledge,
): Target | null {
  const id = link === undefined ? null : conceptOfLink(link);
  if (id === null) return null;
  const concept = concepts.get(id);
  const tone = topics.get(concept?.topicIds[0] ?? '')?.color ?? 'gray';
  return { id, title: concept?.title ?? null, tone };
}

/** The title is looked up whenever it is shown. The last one that was known stays when there is none any more. */
const wordsOf = (branch: Branch, knowledge: Knowledge): string =>
  (branch.isNamed && targetOf(branch, knowledge)?.title) || branch.text;

/** For what is stored: backups and the search do not look anything up. */
export function withPresentTitles(map: Mindmap, knowledge: Knowledge): Mindmap {
  const copy = structuredClone(map);
  for (const branch of branchesIn(copy.root)) branch.text = wordsOf(branch, knowledge);
  return copy;
}

/** A line between two branches: a connection of the knowledge, or one that is only drawn. */
export interface Drawn {
  note?: string | undefined;
  id: string;
  from: string;
  to: string;
  text: string;
  tone: ColorName;
  style: LineStyle;
  isDirected: boolean;
  /** Only on this map. */
  isOwn: boolean;
  bend: number;
}

interface OnMap {
  drawn: readonly Drawn[];
  /** What stands on the line to a branch, because it is connected with the one above it. */
  labels: ReadonlyMap<string, string>;
  /** The connection behind such a label. */
  behindLabels: ReadonlyMap<string, Id>;
}

const BEND = 34;
const APART = 26;

/** The connections between the concepts on a map appear by themselves. A branch is none, and says nothing about them. */
export function connectionsOn(map: Mindmap, knowledge: Knowledge): OnMap {
  const drawn: Drawn[] = [];
  const labels = new Map<string, string>();
  const behindLabels = new Map<string, Id>();
  const onMap = map.hidesConnections ? new Map<Id, Branch>() : conceptBranches(map);
  const parents = new Map(
    branchesIn(map.root).flatMap((branch) =>
      branch.children.flatMap((child) => (child.isLoose ? [] : [[child.id, branch.id] as const])),
    ),
  );
  const between = new Map<string, number>();
  const adjacency = selectAdjacency(knowledge);
  for (const [conceptId, branch] of onMap) {
    for (const { relationship } of adjacency.get(conceptId) ?? []) {
      const other = onMap.get(relationship.targetId);
      // The other end has it as well.
      if (relationship.sourceId !== conceptId || !other) continue;
      const { id, directed } = relationship;
      const type = knowledge.relationshipTypes.get(relationship.typeId);
      const isBelow = parents.get(other.id) === branch.id;
      if (isBelow || parents.get(branch.id) === other.id) {
        const child = isBelow ? other.id : branch.id;
        const phrase = connectionPhrase(relationship, type, isBelow);
        labels.set(child, [labels.get(child) ?? [], phrase].flat().join(', '));
        if (!behindLabels.has(child)) behindLabels.set(child, id);
        continue;
      }
      const pair = [branch.id, other.id].toSorted().join(' ');
      const count = between.get(pair) ?? 0;
      between.set(pair, count + 1);
      drawn.push({
        id,
        from: branch.id,
        to: other.id,
        text: connectionPhrase(relationship, type, true),
        tone: type?.color ?? 'gray',
        style: type?.line ?? 'solid',
        isDirected: directed,
        isOwn: false,
        note: relationship.note,
        bend: BEND + count * APART,
      });
    }
  }
  for (const line of map.lines) {
    const look = { tone: 'gray', style: 'dashed', bend: BEND } as const;
    drawn.push({ ...line, ...look, isDirected: true, isOwn: true });
  }
  return { drawn, labels, behindLabels };
}

export const lookOf = (map: Mindmap, knowledge: Knowledge): Look => ({
  measure,
  labels: connectionsOn(map, knowledge).labels,
  wordsOf: (branch) => wordsOf(branch, knowledge),
});

export interface Related {
  id: Id;
  title: string;
  phrase: string;
  tone: ColorName;
}

/** The concepts that are connected with one on the map, and are not there themselves. */
export function relatedTo(branch: Branch, map: Mindmap, knowledge: Knowledge): Related[] {
  const target = targetOf(branch, knowledge);
  if (!target) return [];
  const onMap = conceptBranches(map);
  const found = new Map<Id, Related>();
  const connections = selectAdjacency(knowledge).get(target.id) ?? [];
  for (const { relationship, otherId: id } of connections) {
    const isOutgoing = relationship.sourceId === target.id;
    const concept = knowledge.concepts.get(id);
    if (!concept || onMap.has(id) || found.has(id)) continue;
    const type = knowledge.relationshipTypes.get(relationship.typeId);
    const phrase = connectionPhrase(relationship, type, isOutgoing);
    found.set(id, { id, title: concept.title, phrase, tone: type?.color ?? 'gray' });
  }
  return [...found.values()];
}
