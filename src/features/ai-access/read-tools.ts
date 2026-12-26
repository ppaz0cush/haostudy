import type { MentionPage } from '@/contract';
import { findAttachment, readAttachment, readAllContent, readContent, useEntities } from '@/data';
import { COLLECTION_NAMES, type CollectionName, type Concept, type Id } from '@/domain';
import { askServer } from './ask-server';
import type { ReadableCollection, ToolContent } from './tools';

export const json = (value: unknown): ToolContent => ({
  type: 'text',
  text: JSON.stringify(value),
});
const text = (value: string): ToolContent => ({ type: 'text', text: value });

const state = () => useEntities.getState();
/** The compiler refuses this line when a new kind of record is missing in `tools.ts`. */
const IN_MEMORY: readonly ReadableCollection[] = COLLECTION_NAMES;
const isInMemory = (name: ReadableCollection): name is CollectionName => IN_MEMORY.includes(name);

export async function getOverview(): Promise<ToolContent[]> {
  const overview = await askServer('/overview');
  const collections = Object.fromEntries(
    COLLECTION_NAMES.map((name) => [name, state()[name].size]),
  );
  return [json({ ...overview, collections })];
}

export const search = async (args: object): Promise<ToolContent[]> => [
  json(await askServer('/search', { ...args })),
];

export const getGraph = async ({
  id,
  limit = 100,
  ...options
}: {
  id: Id;
  limit?: number;
}): Promise<ToolContent[]> => [json(await askServer('/graph', { of: id, limit, ...options }))];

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
      next: next < records.length ? next : null,
      records: page,
    }),
  ];
}

async function allRecords(collection: ReadableCollection): Promise<object[]> {
  if (isInMemory(collection)) return [...state()[collection].values()];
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

/** What the API can say about an item in addition. Records of other kinds are returned as they are stored. */
const PARTS: Partial<Record<CollectionName, string>> = {
  concepts: 'document,connections,boards,questions,topics',
  questions: 'answer,concepts,reviews',
  boards: 'nodes,connections',
};

export async function getRecord({ id, raw }: { id: Id; raw?: boolean }): Promise<ToolContent[]> {
  const collection = COLLECTION_NAMES.find((name) => state()[name].has(id));
  if (collection) {
    if (!raw && collection === 'topics') return describeTopic(id);
    if (!raw && PARTS[collection]) return describeItem(collection, id);
    return [json({ collection, ...state()[collection].get(id) })];
  }
  const document = await readContent('documents', id);
  if (document) {
    if (raw) return [json({ collection: 'documents', ...document })];
    const { about, content } = separate(await askServer<Text>(`/documents/${id}`));
    return [json({ collection: 'documents', ...about }), ...content];
  }
  const drawing = await readContent('drawings', id);
  if (drawing) return [json({ collection: 'drawings', ...drawing })];
  const attachment = await findAttachment(id);
  if (attachment) return [json({ collection: 'attachments', ...attachment })];
  throw new Error(`There is nothing with the id "${id}". Use search to find it.`);
}

interface Text {
  markdown: string;
}

/** Markdown is easier to read on its own than inside of JSON, where every line break is written as a sign. */
function separate(found: Text | null | undefined) {
  if (!found) return { about: found, content: [] };
  const { markdown, ...about } = found;
  return { about: { ...about, follows: 'as Markdown' }, content: [text(markdown)] };
}

interface Item {
  topicIds: Id[];
  topics?: object[];
  document?: Text | null;
  answer?: Text | null;
}

async function describeItem(collection: CollectionName, id: Id): Promise<ToolContent[]> {
  const [item, mentions] = await Promise.all([
    askServer<Item>(`/${collection}/${id}`, { include: PARTS[collection] }),
    collection === 'boards'
      ? undefined
      : askServer<Partial<MentionPage>>('/mentions', { of: id, limit: 200 }),
  ]);
  const document = separate(item.document);
  const answer = separate(item.answer);
  const topics = item.topics ?? item.topicIds.map((topic) => state().topics.get(topic)).map(toName);
  return [
    json({
      collection,
      ...item,
      topics,
      mentionedIn: mentions?.items,
      document: document.about,
      answer: answer.about,
    }),
    ...document.content,
    ...answer.content,
  ];
}

const toName = (named: { id: Id; name: string } | undefined) =>
  named && { id: named.id, name: named.name };

/** The API has no such answer: a program asks for the concepts, questions and boards of a topic one by one. */
function describeTopic(id: Id): ToolContent[] {
  const { topics, concepts, questions, boards } = state();
  const { fundamentalConceptIds, ...properties } = topics.get(id)!;
  const isInTopic = ({ topicIds }: { topicIds: readonly Id[] }) => topicIds.includes(id);
  const toConcept = ({ id: conceptId, title, status, archivedAt }: Concept) => ({
    id: conceptId,
    title,
    status,
    archivedAt,
  });
  return [
    json({
      collection: 'topics',
      ...properties,
      fundamentals: fundamentalConceptIds.flatMap((conceptId) => {
        const concept = concepts.get(conceptId);
        return concept ? [toConcept(concept)] : [];
      }),
      concepts: [...concepts.values()].filter(isInTopic).map(toConcept),
      questions: [...questions.values()]
        .filter(isInTopic)
        .map(({ id: questionId, title, status, confidence, archivedAt }) => ({
          id: questionId,
          title,
          status,
          confidence,
          archivedAt,
        })),
      boards: [...boards.values()].filter(isInTopic).map(toName),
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
