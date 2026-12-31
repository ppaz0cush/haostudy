import {
  drawingOf,
  type Board,
  type BoardNode,
  type Id,
  type Question,
  type Relationship,
  type Topic,
} from '../entities';
import { onOneLine } from '../lines';
import type { CollectionName } from '../transaction';

/** The concepts on boards. On one that is a drawing, these are the ones that its shapes lead to: `linked` has them by the id of the drawing. */
export function conceptsOn(
  boards: readonly Pick<Board, 'id' | 'drawingIds'>[],
  nodes: Iterable<Pick<BoardNode, 'boardId' | 'conceptId'>>,
  linked: ReadonlyMap<Id, readonly Id[]>,
): Set<Id> {
  const ids = new Set(boards.map(({ id }) => id));
  return new Set([
    ...[...nodes].flatMap(({ boardId, conceptId }) => (ids.has(boardId) ? [conceptId] : [])),
    ...boards.flatMap((board) => linked.get(drawingOf(board) ?? '') ?? []),
  ]);
}

/** A text or drawing that leads to concepts, by what it belongs to: a board, a concept, a question, an attempt or a template. */
export interface Leading {
  type: 'board' | 'text' | 'answer' | 'attempt' | 'template';
  id: Id;
  conceptIds: readonly Id[];
}

/** Why a concept stays when its boards are deleted, and the record that needs it. */
export interface Need {
  type: Leading['type'] | 'question' | 'topic' | 'connection';
  id: Id;
}

/** What could need a concept, apart from the boards that go. */
export interface Surroundings {
  nodes: Iterable<Pick<BoardNode, 'boardId' | 'conceptId'>>;
  questions: Iterable<Pick<Question, 'id' | 'conceptIds'>>;
  topics: Iterable<Pick<Topic, 'id' | 'fundamentalConceptIds'>>;
  relationships: Iterable<Pick<Relationship, 'sourceId' | 'targetId'>>;
  /** Everything that leads to one of the concepts, also from the text of another one of them. */
  links: Iterable<Leading>;
}

/**
 * Which concepts of boards are nowhere else, so that they can go together with these boards, and what needs the others. Two concepts of these boards that are
 * connected do not keep each other, because otherwise a single one that is used elsewhere would keep nearly all. But a text that stays keeps what it links to.
 */
export function onlyHere(
  boardIds: readonly Id[],
  conceptIds: Iterable<Id>,
  { nodes, questions, topics, relationships, links }: Surroundings,
): { going: Id[]; staying: Map<Id, Need[]> } {
  const boards = new Set(boardIds);
  const concepts = new Set(conceptIds);
  const staying = new Map<Id, Need[]>();
  const keep = (id: Id, type: Need['type'], neededBy: Id) => {
    if (!concepts.has(id)) return;
    const needs = staying.get(id);
    if (!needs) staying.set(id, [{ type, id: neededBy }]);
    else if (!needs.some((need) => need.id === neededBy && need.type === type))
      needs.push({ type, id: neededBy });
  };

  for (const { boardId, conceptId } of nodes) {
    if (!boards.has(boardId)) keep(conceptId, 'board', boardId);
  }
  for (const { id, conceptIds: used } of questions)
    used.forEach((one) => keep(one, 'question', id));
  for (const { id, fundamentalConceptIds } of topics) {
    fundamentalConceptIds.forEach((one) => keep(one, 'topic', id));
  }
  for (const { sourceId, targetId } of relationships) {
    if (!concepts.has(targetId)) keep(sourceId, 'connection', targetId);
    if (!concepts.has(sourceId)) keep(targetId, 'connection', sourceId);
  }
  const texts = new Map<Id, readonly Id[]>();
  for (const { type, id, conceptIds: linked } of links) {
    if (type === 'text' && concepts.has(id)) texts.set(id, [...(texts.get(id) ?? []), ...linked]);
    else if (type !== 'board' || !boards.has(id)) linked.forEach((one) => keep(one, type, id));
  }

  // Grows while it is read: whatever stays because of a text can have a text with links itself.
  const kept = new Set(staying.keys());
  for (const id of kept) {
    for (const one of texts.get(id) ?? []) {
      if (one === id || !concepts.has(one)) continue;
      keep(one, 'text', id);
      kept.add(one);
    }
  }
  return { going: [...concepts].filter((id) => !kept.has(id)), staying };
}

const WORDS = {
  board: ['on board', 'boards'],
  question: ['in question', 'questions'],
  topic: ['fundamental of topic', 'topics'],
  connection: ['connected with', 'concepts'],
  text: ['linked in the text of', 'concepts'],
  answer: ['linked in the answer to', 'questions'],
  attempt: ['linked in an attempt at', 'attempts'],
  template: ['linked in template', 'templates'],
} as const satisfies Record<Need['type'], readonly [words: string, collection: CollectionName]>;

/** What is known of a record that needs something. An attempt has no name of its own, only its question. */
interface Needing {
  title?: string;
  name?: string;
  archivedAt?: string | null;
  questionId?: Id;
}

/** For example: on board “Payments”. */
export function describeNeed(
  { type, id }: Need,
  get: (collection: (typeof WORDS)[Need['type']][1], id: Id) => Needing | undefined,
): string {
  const [words, collection] = WORDS[type];
  const found = get(collection, id);
  const record = found?.questionId ? get('questions', found.questionId) : found;
  const name = onOneLine(record?.title ?? record?.name ?? '') || '(no title)';
  return `${words} “${name}”${record?.archivedAt ? ' (archived)' : ''}`;
}
