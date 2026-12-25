import {
  findAttachment,
  readAttachment,
  readAllContent,
  readContent,
  selectAdjacency,
  selectConceptsByTopic,
  selectNodesByBoard,
  selectNodesByConcept,
  selectQuestionsByTopic,
  selectRelationshipTypes,
  selectReviewsByQuestion,
  selectTopics,
  useEntities,
} from '@/data';
import {
  blocksToMarkdown,
  COLLECTION_NAMES,
  confidenceLabel,
  connectionPhrase,
  exploreFrom,
  fitsMarkdown,
  readinessOf,
  type Archivable,
  type CollectionName,
  type Concept,
  type Direction,
  type DocBlock,
  type Id,
  type Question,
  type Relationship,
} from '@/domain';
import type { ReadableCollection, ToolContent } from './tools';

export const json = (value: unknown): ToolContent => ({
  type: 'text',
  text: JSON.stringify(value),
});

const state = () => useEntities.getState();
const isCollection = (name: string): name is CollectionName =>
  (COLLECTION_NAMES as readonly string[]).includes(name);

const topicsOf = (ids: readonly Id[]) =>
  ids.flatMap((id) => {
    const topic = state().topics.get(id);
    return topic ? [{ id, name: topic.name }] : [];
  });

/** The app leaves out what is archived. An assistant has to know that it is there, and that it is put away. */
const markArchived = (record: Archivable | undefined) =>
  record?.archivedAt ? { archived: true } : {};

const conceptRef = (id: Id) => {
  const concept = state().concepts.get(id);
  return { id, title: concept?.title, ...markArchived(concept) };
};
const conceptsWith = (isMeant: (concept: Concept) => boolean) =>
  [...state().concepts.values()]
    .filter(isMeant)
    .map(({ id, status }) => ({ ...conceptRef(id), status }));
const questionsWith = (isMeant: (question: Question) => boolean) =>
  [...state().questions.values()].filter(isMeant).map((question) => {
    const { id, title, status, confidence } = question;
    return { id, title, status, confidence, ...markArchived(question) };
  });

export function getOverview(): ToolContent[] {
  const entities = state();
  const readiness = (questions: readonly Question[]) => {
    const { total, weak, byConfidence, lastReviewedAt } = readinessOf(questions);
    return { questions: total, needsPractice: weak, notRated: byConfidence[0], lastReviewedAt };
  };
  return [
    json({
      about: {
        concept:
          'One piece of knowledge with a rich-text document. Exists once and can be on many boards.',
        status:
          'How far a concept or question is, set by the user: new is only noted down, editing is still being written, then learning, and solid is known well.',
        relationship:
          'A connection between two concepts, of a certain kind. Reads from both sides, for example "uses" and "used by".',
        question:
          'An interview question with an answer. Refers to the concepts it is about in conceptIds. Its note is what the user wants to remember for the next attempt, often a weak point.',
        confidence:
          'How well the user recalled an answer: 1 blank, 2 weak, 3 partial, 4 good, 5 fluent, null not rated. Below 4 needs practice.',
        board: 'Concepts arranged by hand. Each boardNode places one concept.',
        topic:
          'A label for concepts, questions and boards. Its fundamentals are an ordered list for revision.',
        archived:
          'Put away: hidden in the tables and the search of the app, but complete and still connected. Whatever refers to it says archived: true. Graphs and the numbers of the topics leave it out.',
        dates: 'UTC. updatedAt can be set by hand by the user.',
      },
      counts: {
        ...Object.fromEntries(COLLECTION_NAMES.map((name) => [name, entities[name].size])),
        archivedConcepts: countArchived(entities.concepts),
        archivedQuestions: countArchived(entities.questions),
      },
      topics: selectTopics(entities).map(({ id, name, description }) => ({
        id,
        name,
        description,
        concepts: selectConceptsByTopic(entities).get(id)?.length ?? 0,
        ...readiness(selectQuestionsByTopic(entities).get(id) ?? []),
      })),
      kindsOfConnection: selectRelationshipTypes(entities).map(
        ({ id, name, inverseName, directed }) => ({ id, name, inverseName, directed }),
      ),
    }),
  ];
}

const countArchived = (records: ReadonlyMap<Id, Archivable>): number =>
  [...records.values()].filter(({ archivedAt }) => archivedAt !== null).length;

const WITH_TOPICS: readonly ReadableCollection[] = ['concepts', 'questions', 'boards'];

/** Finding nothing would tell the assistant that the topic is empty. */
function requireTopic(collection: ReadableCollection, topicId: Id): void {
  if (!WITH_TOPICS.includes(collection)) {
    throw new Error(
      `Only these collections belong to topics: ${WITH_TOPICS.join(', ')}. List "${collection}" without topic_id.`,
    );
  }
  if (!state().topics.has(topicId)) {
    throw new Error(`There is no topic with the id "${topicId}". get_overview lists all of them.`);
  }
}

export async function listRecords(args: {
  collection: ReadableCollection;
  topic_id?: Id;
  offset?: number;
  limit?: number;
}): Promise<ToolContent[]> {
  const { collection, topic_id: topicId, offset = 0, limit = 50 } = args;
  if (topicId) requireTopic(collection, topicId);
  const all = await allRecords(collection);
  const records = topicId
    ? all.filter((record) => (record as Partial<Concept>).topicIds?.includes(topicId))
    : all;
  const page = records.slice(offset, offset + limit);
  const next = offset + page.length;
  return [
    json({
      collection,
      total: records.length,
      offset,
      nextOffset: next < records.length ? next : null,
      records: page,
    }),
  ];
}

async function allRecords(collection: ReadableCollection): Promise<object[]> {
  if (isCollection(collection)) return [...state()[collection].values()];
  switch (collection) {
    case 'documents':
      return (await readAllContent('documents')).map((document) => {
        const { blocks: _, ...details } = document;
        return details;
      });
    case 'drawings':
      return (await readAllContent('drawings')).map(({ content, conflicts, ...drawing }) => ({
        ...drawing,
        plainText: content.plainText,
        otherVersions: conflicts.length,
      }));
    case 'attachments':
      return readAllContent('attachments');
  }
}

export async function getRecord({ id, raw }: { id: Id; raw?: boolean }): Promise<ToolContent[]> {
  const entities = state();
  const concept = entities.concepts.get(id);
  if (concept && !raw) return describeConcept(concept);
  const question = entities.questions.get(id);
  if (question && !raw) return describeQuestion(question);
  if (entities.boards.has(id) && !raw) return describeBoard(id);
  if (entities.topics.has(id) && !raw) return describeTopic(id);
  for (const name of COLLECTION_NAMES) {
    const record = entities[name].get(id);
    if (record) return [json({ collection: name, ...record })];
  }

  const document = await readContent('documents', id);
  if (document) {
    if (raw) return [json({ collection: 'documents', ...document })];
    const { blocks, plainText: _, ...details } = document;
    const { about, content } = asMarkdown(blocks);
    return [json({ collection: 'documents', ...details, text: about }), ...content];
  }
  const drawing = await readContent('drawings', id);
  if (drawing) return [json({ collection: 'drawings', ...drawing })];
  const attachment = await findAttachment(id);
  if (attachment) return [json({ collection: 'attachments', ...attachment })];
  throw new Error(`There is nothing with the id "${id}". Use search to find it.`);
}

const text = (value: string): ToolContent => ({ type: 'text', text: value });

/** `isComplete` as in the API of the server: whether Markdown can express everything in this text. */
const asMarkdown = (blocks: readonly DocBlock[]) => ({
  about: { follows: 'as Markdown', isComplete: fitsMarkdown(blocks) },
  content: [text(blocksToMarkdown(blocks))],
});

async function documentOf(id: Id | null) {
  const document = id ? await readContent('documents', id) : undefined;
  return document ? asMarkdown(document.blocks) : { about: null, content: [] };
}

async function describeConcept(concept: Concept): Promise<ToolContent[]> {
  const entities = state();
  const { topicIds, ...properties } = concept;
  const document = await documentOf(concept.documentId);
  return [
    json({
      collection: 'concepts',
      ...properties,
      topics: topicsOf(topicIds),
      connections: (selectAdjacency(entities).get(concept.id) ?? []).map(({ relationship }) =>
        describeConnection(relationship),
      ),
      questions: questionsWith(({ conceptIds }) => conceptIds.includes(concept.id)),
      boards: (selectNodesByConcept(entities).get(concept.id) ?? []).map(({ boardId }) => ({
        id: boardId,
        name: entities.boards.get(boardId)?.name,
      })),
      document: document.about,
    }),
    ...document.content,
  ];
}

async function describeQuestion(question: Question): Promise<ToolContent[]> {
  // The difficulty is no longer part of the app.
  const { topicIds, conceptIds, difficulty: _, ...properties } = question;
  const answer = await documentOf(question.answerDocumentId);
  return [
    json({
      collection: 'questions',
      ...properties,
      recall: confidenceLabel(question.confidence),
      topics: topicsOf(topicIds),
      concepts: conceptIds.map(conceptRef),
      reviews: (selectReviewsByQuestion(state()).get(question.id) ?? []).map(
        ({ reviewedAt, confidence }) => ({ reviewedAt, confidence }),
      ),
      answer: answer.about,
    }),
    ...answer.content,
  ];
}

function describeBoard(id: Id): ToolContent[] {
  const entities = state();
  const { topicIds, hiddenRelationshipIds, ...properties } = entities.boards.get(id)!;
  const nodes = selectNodesByBoard(entities).get(id) ?? [];
  const hidden = new Set(hiddenRelationshipIds);
  return [
    json({
      collection: 'boards',
      ...properties,
      topics: topicsOf(topicIds),
      nodes: nodes.map(({ id: nodeId, conceptId, x, y, width, height, shape, color }) => ({
        id: nodeId,
        concept: conceptRef(conceptId),
        x,
        y,
        width,
        height,
        shape,
        color,
      })),
      connections: connectionsBetween(new Set(nodes.map(({ conceptId }) => conceptId)))
        .filter((relationship) => !hidden.has(relationship.id))
        .map(describeConnection),
      hiddenConnectionIds: hiddenRelationshipIds,
    }),
  ];
}

function describeTopic(id: Id): ToolContent[] {
  const entities = state();
  const { fundamentalConceptIds, ...properties } = entities.topics.get(id)!;
  return [
    json({
      collection: 'topics',
      ...properties,
      fundamentals: fundamentalConceptIds.map(conceptRef),
      concepts: conceptsWith(({ topicIds }) => topicIds.includes(id)),
      questions: questionsWith(({ topicIds }) => topicIds.includes(id)),
      boards: [...entities.boards.values()]
        .filter(({ topicIds }) => topicIds.includes(id))
        .map(({ id: boardId, name }) => ({ id: boardId, name })),
    }),
  ];
}

const phraseOf = (relationship: Relationship) =>
  connectionPhrase(relationship, state().relationshipTypes.get(relationship.typeId), true);

/** In the same form as in the API of the server, see `toConnection` there. */
function describeConnection(relationship: Relationship) {
  const { id, sourceId, targetId, typeId, directed, label } = relationship;
  const source = conceptRef(sourceId);
  const target = conceptRef(targetId);
  const reads = `${source.title} ${phraseOf(relationship)} ${target.title}`;
  return { id, reads, source, target, kindId: typeId, directed, label };
}

const connectionsBetween = (ids: ReadonlySet<Id>) =>
  [...state().relationships.values()].filter(
    ({ sourceId, targetId }) => ids.has(sourceId) && ids.has(targetId),
  );

export function getGraph(args: {
  id: Id;
  depth?: number;
  direction?: Direction;
  limit?: number;
}): ToolContent[] {
  const { id, depth = 1, direction = 'any', limit = 100 } = args;
  const { concepts, questions } = state();
  const question = questions.get(id);
  if (!question && !concepts.has(id)) {
    throw new Error(`There is no concept or question with the id "${id}".`);
  }
  const { distances, total } = exploreFrom(selectAdjacency(state()), {
    centerId: id,
    attachedIds: question?.conceptIds,
    depth,
    direction,
    limit,
    isVisible: (conceptId) => concepts.get(conceptId)?.archivedAt === null,
  });
  const shown = [...distances].filter(([conceptId]) => concepts.has(conceptId));
  return [
    json({
      center: { id, title: (question ?? concepts.get(id))?.title },
      about: question?.conceptIds,
      concepts: shown.map(([conceptId, steps]) => ({ ...conceptRef(conceptId), steps })),
      // Without the titles, which are in the list of concepts already.
      connections: connectionsBetween(new Set(distances.keys())).map((relationship) => ({
        id: relationship.id,
        sourceId: relationship.sourceId,
        says: phraseOf(relationship),
        targetId: relationship.targetId,
        kindId: relationship.typeId,
        directed: relationship.directed,
      })),
      leftOut: total - distances.size,
    }),
  ];
}

const MAX_FILE = 8 * 1024 * 1024;
const MAX_TEXT = 200_000;
/** The only formats that models accept as images. */
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

export async function getAttachment({ id }: { id: Id }): Promise<ToolContent[]> {
  const attachment = await findAttachment(id);
  if (!attachment) throw new Error(`There is no file with the id "${id}".`);
  const { mimeType, size } = attachment;
  const details = json(attachment);
  if (size > MAX_FILE) throw new Error(`This file is too large to read (${size} bytes).`);
  if (IMAGE_TYPES.includes(mimeType)) {
    return [details, { type: 'image', data: await toBase64(await readAttachment(id)), mimeType }];
  }
  if (mimeType.startsWith('text/') || /svg|json|xml/.test(mimeType)) {
    const content = await (await readAttachment(id)).text();
    return [details, text(shorten(content, MAX_TEXT))];
  }
  throw new Error(`Files of the type ${mimeType} cannot be read.`);
}

export const shorten = (value: string, limit: number): string =>
  value.length > limit ? `${value.slice(0, limit)}\n… shortened` : value;

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(blob);
  });
