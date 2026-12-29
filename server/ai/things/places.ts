import type { Id } from '@/domain';
import { getBoard } from '../../boards/boards';
import type { BoardAnswer } from '../../boards/schema';
import { getDrawing, getDrawingContent } from '../../drawings/drawings';
import { read, readRecord } from '../../shared/read';
import { all, withIds } from '../../shared/selection';
import { getSubpage, listSubpages } from '../../subpages/subpages';
import { getTopic } from '../../topics/topics';
import { getView } from '../../views/views';
import { PATHS } from '../addresses';
import { LISTS, filterOf, type Filter } from '../lists';
import { describeDrawing } from './drawn';
import { listed, namesOf, paragraphs, type Reader, type Thing } from './thing';

/** Its elements are told as those of any other drawing, so that nobody needs a picture to understand it. */
async function readDrawnBoard(
  db: D1Database,
  { name, topicIds, subpageIds, ...fields }: BoardAnswer,
  drawingId: Id,
): Promise<Thing> {
  const [topics, subpages, drawing, drawn] = await Promise.all([
    namesOf(db, 'topics', topicIds),
    namesOf(db, 'subpages', subpageIds),
    getDrawing(db, drawingId),
    getDrawingContent(db, drawingId).then((stored) => describeDrawing(db, stored)),
  ]);
  return {
    title: name,
    text: paragraphs(
      fields.description,
      `This board is a drawing. save_drawing changes it, with the \`id\` "${drawingId}" and the \`version\` "${drawing.version}".`,
      drawn,
    ),
    path: PATHS.board(fields.id),
    fields: { ...fields, drawingVersion: drawing.version, topics, subpages },
  };
}

export const readBoard: Reader = async ({ DB: db }, id) => {
  const board = await getBoard(db, id, ['nodes', 'frames', 'connections']);
  const { nodes = [], frames = [], connections = [], ...rest } = board;
  if (rest.drawingId) return readDrawnBoard(db, rest, rest.drawingId);
  const { name, topicIds, subpageIds, ...fields } = rest;
  const [topics, subpages, on] = await Promise.all([
    namesOf(db, 'topics', topicIds),
    namesOf(db, 'subpages', subpageIds),
    read(db, {
      concepts: withIds(
        'concepts',
        nodes.map(({ conceptId }) => conceptId),
      ),
      topics: all('topics'),
    }),
  ]);
  const topicNames = new Map(on.topics.map(({ value }) => [value.id, value.name]));
  // The app shows them as colors.
  const topicsOf = new Map(
    on.concepts.map(({ value }) => [value.id, value.topicIds.map((one) => topicNames.get(one))]),
  );
  const titles = new Map(nodes.map(({ conceptId, title }) => [conceptId, title]));
  return {
    title: name,
    text: paragraphs(
      fields.description,
      listed(
        `The ${nodes.length} concepts on it with their ids and topics, from top to bottom:`,
        nodes.map(({ conceptId, title, archivedAt }) =>
          [
            `${title} (${conceptId}${archivedAt ? ', archived' : ''})`,
            ...(topicsOf.get(conceptId) ?? []),
          ].join(', '),
        ),
      ),
      listed(
        `The ${frames.length} frames on it with their ids, and what is in them:`,
        frames.map(
          ({ id: frameId, title, conceptIds }) =>
            `${title} (${frameId}): ${conceptIds.map((one) => titles.get(one)).join(', ') || 'nothing'}`,
        ),
      ),
      listed(
        `The ${connections.length} connections that it shows between them:`,
        connections.map(({ reads }) => reads),
      ),
    ),
    path: PATHS.board(id),
    fields: { ...fields, topics, subpages },
  };
};

const MAIN_FIELDS = {
  concepts: ['id', 'title', 'status'],
  questions: ['id', 'title', 'confidence', 'status'],
  boards: ['id', 'name'],
};
type MainKind = keyof typeof MAIN_FIELDS;

/** The first concepts, questions or boards that a filter finds. */
async function firstOf(db: D1Database, kind: MainKind, filter: Filter) {
  const { items, total } = await LISTS[kind].find(db, { sort: 'title', ...filter, limit: 100 });
  const names = MAIN_FIELDS[kind];
  return {
    items: items.map((item) =>
      Object.fromEntries(Object.entries(item).filter(([name]) => names.includes(name))),
    ),
    total,
    rest: `list_records with ${JSON.stringify({ kind, ...filter })}`,
  };
}

export const readTopic: Reader = async ({ DB: db }, id) => {
  const topic = await getTopic(db, id);
  const { name, ...fields } = topic;
  const filter = { topicIds: [id] };
  const [{ found }, concepts, questions, boards] = await Promise.all([
    read(db, { found: withIds('concepts', fields.fundamentalConceptIds) }),
    firstOf(db, 'concepts', filter),
    firstOf(db, 'questions', filter),
    firstOf(db, 'boards', filter),
  ]);
  const titles = new Map(found.map(({ value }) => [value.id, value.title]));
  return {
    title: name,
    text: paragraphs(
      fields.description,
      listed(
        'Its fundamentals, in the order in which the user wants to learn them:',
        fields.fundamentalConceptIds.map(
          (conceptId) => `${titles.get(conceptId) ?? 'Unknown'} (${conceptId})`,
        ),
      ),
    ),
    path: PATHS.topic(id),
    fields,
    lists: { concepts, questions, boards },
  };
};

export const readSubpage: Reader = async ({ DB: db }, id) => {
  const subpage = await getSubpage(db, id);
  const { name, ...fields } = subpage;
  const [{ items }, on] = await Promise.all([
    listSubpages(db, { limit: 200, offset: 0 }),
    firstOf(db, subpage.of, { subpageId: id }),
  ]);
  const inIt = items.filter(({ parentId }) => parentId === id);
  return {
    title: name,
    text: `A subpage of ${subpage.of}. The user puts there what belongs together for him.`,
    path: PATHS.subpage(subpage.of, id),
    fields: { ...fields, subpages: inIt.map((one) => ({ id: one.id, name: one.name })) },
    lists: { [subpage.of]: on },
  };
};

export const readView: Reader = async ({ DB: db }, id) => {
  const view = await getView(db, id);
  const { name, subpageIds, filter: _, ...fields } = view;
  const filter = filterOf(view);
  const [subpages, found] = await Promise.all([
    namesOf(db, 'subpages', subpageIds),
    firstOf(db, view.of, filter),
  ]);
  return {
    title: name,
    text: `A selection of ${view.of} that the user has saved. It shows those with ${JSON.stringify(filter)}.`,
    path: PATHS.view(view),
    fields: { ...fields, subpages, filter },
    lists: { [view.of]: found },
  };
};

/** A concept on a board. */
export const readNode: Reader = async ({ DB: db }, id) => {
  const { value } = await readRecord(db, 'boardNodes', id);
  const [concept, board] = await Promise.all([
    readRecord(db, 'concepts', value.conceptId),
    readRecord(db, 'boards', value.boardId),
  ]);
  return {
    title: concept.value.title,
    text: `Stands on the board "${board.value.name}".`,
    path: PATHS.board(value.boardId),
    fields: { ...value },
  };
};

/** A frame around concepts on a board. */
export const readFrame: Reader = async ({ DB: db }, id) => {
  const { value } = await readRecord(db, 'boardFrames', id);
  const board = await getBoard(db, value.boardId, ['nodes', 'frames']);
  const { conceptIds = [] } = board.frames?.find((frame) => frame.id === id) ?? {};
  const inside = board.nodes?.filter(({ conceptId }) => conceptIds.includes(conceptId)) ?? [];
  return {
    title: value.title,
    text: paragraphs(
      `A frame on the board "${board.name}".`,
      listed(
        'The concepts in it:',
        inside.map(({ conceptId, title }) => `${title} (${conceptId})`),
      ),
    ),
    path: PATHS.board(value.boardId),
    fields: { ...value, conceptIds },
  };
};
