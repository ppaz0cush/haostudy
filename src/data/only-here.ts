import {
  conceptsOn,
  describeNeed,
  drawingOf,
  linksInDrawing,
  onlyHere,
  type Board,
  type Concept,
  type Id,
  type LinkedItem,
  type Question,
} from '@/domain';
import { createRecordingTx, useEntities } from './entity-store';
import { getGateway, persistence } from './persistence';
import { readContent } from './read-content';
import { checkOrFail } from './sync';

const byTitle = (a: Concept, b: Concept) => a.title.localeCompare(b.title);

/** What happens when boards are deleted together with the concepts that are nowhere else. */
export interface OnlyHere {
  /** Those of the boards that exist. */
  boards: Board[];
  /** By title, as those that stay. */
  going: Concept[];
  /** The other concepts of these boards, each with what needs it, in plain words. */
  staying: { concept: Concept; reasons: string[] }[];
  /** Questions that a shape leads to. They stay in any case. */
  questions: Question[];
}

/**
 * Only the server has all texts. So everything has to be saved before, also what others have changed has to be here, and it fails when something cannot be
 * read: a link that nobody knows of could be the reason to keep a concept. With `among`, only these concepts are looked at, and any other needs what it uses.
 */
export async function findOnlyHere(
  boardIds: readonly Id[],
  among?: ReadonlySet<Id>,
): Promise<OnlyHere> {
  if (!(await persistence.flush())) {
    throw new Error(
      'This needs a connection, and your latest changes could not be saved: a link in them may lead to one of these concepts.',
    );
  }
  await checkOrFail();
  const existing = <T>(records: ReadonlyMap<Id, T>, ids: Iterable<Id>): T[] =>
    [...ids].flatMap((id) => records.get(id) ?? []);

  const before = useEntities.getState();
  const shapes = new Map<Id, LinkedItem[]>();
  for (const id of existing(before.boards, boardIds).flatMap((board) => drawingOf(board) ?? [])) {
    const drawing = await readContent('drawings', id);
    shapes.set(id, drawing ? linksInDrawing(JSON.stringify(drawing.content.scene)) : []);
  }
  const leadingTo = (wanted: LinkedItem['type']) =>
    new Map(
      [...shapes].map(([id, links]) => [
        id,
        links.flatMap(({ type, id: item }) => (type === wanted ? [item] : [])),
      ]),
    );
  const boards = existing(before.boards, boardIds);
  const candidates = existing(
    before.concepts,
    conceptsOn(boards, before.boardNodes.values(), leadingTo('concept')),
  ).flatMap(({ id }) => (!among || among.has(id) ? [id] : []));
  const links = await getGateway().findLeading(candidates);

  // Nothing waits any more from here on, so this is what there is when somebody deletes it right away.
  const state = useEntities.getState();
  const { get } = createRecordingTx(state);
  const { going, staying } = onlyHere(boardIds, candidates, {
    nodes: state.boardNodes.values(),
    questions: state.questions.values(),
    topics: state.topics.values(),
    relationships: state.relationships.values(),
    links,
  });
  const left = existing(state.boards, boardIds);
  if (left.length === 0) {
    throw new Error(
      boardIds.length === 1 ? 'This board no longer exists' : 'These boards no longer exist',
    );
  }
  return {
    boards: left,
    going: existing(state.concepts, going).toSorted(byTitle),
    staying: existing(state.concepts, staying.keys())
      .toSorted(byTitle)
      .map((concept) => ({
        concept,
        reasons: staying.get(concept.id)!.map((need) => describeNeed(need, get)),
      })),
    questions: existing(state.questions, new Set([...leadingTo('question').values()].flat())),
  };
}
