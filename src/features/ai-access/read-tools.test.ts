import { beforeEach, describe, expect, it } from 'vitest';
import { createDocument, transact } from '@/data';
import { replaceEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { addConcept, addQuestion } from '@/data/testing';
import {
  createBoard,
  createRelationship,
  createTopic,
  markdownToBlocks,
  setConceptsArchived,
  setQuestionsArchived,
  type Concept,
  type Topic,
} from '@/domain';
import { getGraph, getOverview, getRecord, listRecords } from './read-tools';
import type { ReadableCollection, ToolContent } from './tools';

let topic: Topic;
let redis: Concept;
let slots: Concept;

beforeEach(() => {
  const { collections } = emptySnapshot();
  replaceEntities({
    ...collections,
    relationshipTypes: [
      {
        id: 'rlt_uses',
        name: 'uses',
        inverseName: 'used by',
        directed: true,
        color: 'blue',
        line: 'solid',
        order: 1,
        createdAt: '2026-12-01T09:30:00.000Z',
        updatedAt: '2026-12-01T09:30:00.000Z',
      },
    ],
  });
  topic = transact({ label: 'Add topic' }, (tx) => createTopic(tx, { name: 'Databases' }));
  redis = addConcept('Redis', { topicIds: [topic.id] });
  slots = addConcept('Hash slots', { topicIds: [topic.id] });
});

const read = async (content: ToolContent[] | Promise<ToolContent[]>) => {
  const [first] = await content;
  return JSON.parse(first?.type === 'text' ? first.text : '') as Record<string, never>;
};
const connect = (label = '') =>
  transact({ label: 'Connect' }, (tx) =>
    createRelationship(tx, {
      sourceId: redis.id,
      targetId: slots.id,
      typeId: 'rlt_uses',
      label,
    }),
  );

describe('listing the records of a topic', () => {
  it.each(['concepts', 'questions', 'boards'] as const)('works for %s', async (collection) => {
    addConcept('Elsewhere');
    addQuestion('Elsewhere?');
    addQuestion('How do clusters share data?', { topicIds: [topic.id] });
    transact({ label: 'Add board' }, (tx) => createBoard(tx, { name: 'All' }));
    transact({ label: 'Add board' }, (tx) =>
      createBoard(tx, { name: 'Cluster', topicIds: [topic.id] }),
    );
    const { total } = await read(listRecords({ collection, topic_id: topic.id }));
    expect(total).toBe(collection === 'concepts' ? 2 : 1);
  });

  it.each(['topics', 'relationships', 'boardNodes', 'questionReviews', 'documents'] as const)(
    'says so when %s have none, instead of finding nothing',
    async (collection: ReadableCollection) => {
      await expect(listRecords({ collection, topic_id: topic.id })).rejects.toThrow(
        'concepts, questions, boards',
      );
    },
  );

  it('says so when there is no such topic', async () => {
    await expect(listRecords({ collection: 'concepts', topic_id: 'Databases' })).rejects.toThrow(
      'no topic with the id "Databases"',
    );
  });
});

describe('the connections of a concept', () => {
  it('read the same from both of its ends, with the words of the user', async () => {
    const id = connect('spreads its keys over')?.id;
    const connection = {
      id,
      reads: 'Redis spreads its keys over Hash slots',
      source: { id: redis.id, title: 'Redis' },
      target: { id: slots.id, title: 'Hash slots' },
      kindId: 'rlt_uses',
      directed: true,
      label: 'spreads its keys over',
    };
    expect((await read(getRecord({ id: redis.id }))).connections).toEqual([connection]);
    expect((await read(getRecord({ id: slots.id }))).connections).toEqual([connection]);
  });

  it('say of which kind they are in a graph, whatever words they have', async () => {
    const id = connect('spreads its keys over')?.id;
    expect((await read(getGraph({ id: redis.id }))).connections).toEqual([
      {
        id,
        sourceId: redis.id,
        says: 'spreads its keys over',
        targetId: slots.id,
        kindId: 'rlt_uses',
        directed: true,
      },
    ]);
  });
});

describe('what is archived', () => {
  it('is there, and marked, wherever something refers to it', async () => {
    const old = addQuestion('Old?', { conceptIds: [redis.id, slots.id], topicIds: [topic.id] });
    addQuestion('New?', { conceptIds: [redis.id], topicIds: [topic.id] });
    connect();
    const board = transact({ label: 'Add board' }, (tx) =>
      createBoard(tx, { name: 'Cluster' }, new Map([[slots.id, { x: 0, y: 0 }]])),
    );
    transact({ label: 'Archive' }, (tx) => {
      setQuestionsArchived(tx, [old.id], true);
      setConceptsArchived(tx, [slots.id], true);
    });

    const concept = await read(getRecord({ id: redis.id }));
    expect(concept.questions).toEqual([
      expect.objectContaining({ title: 'Old?', archived: true }),
      expect.not.objectContaining({ archived: true }),
    ]);
    expect(concept.connections).toEqual([
      expect.objectContaining({ target: { id: slots.id, title: 'Hash slots', archived: true } }),
    ]);
    const { concepts } = await read(getRecord({ id: old.id }));
    expect(concepts).toEqual([
      { id: redis.id, title: 'Redis' },
      { id: slots.id, title: 'Hash slots', archived: true },
    ]);
    const { nodes } = await read(getRecord({ id: board.id }));
    expect(nodes).toEqual([
      expect.objectContaining({ concept: { id: slots.id, title: 'Hash slots', archived: true } }),
    ]);
    const all = await read(getRecord({ id: topic.id }));
    expect(all.questions).toHaveLength(2);
    expect(all.concepts).toEqual([
      expect.objectContaining({ title: 'Redis' }),
      expect.objectContaining({ title: 'Hash slots', archived: true }),
    ]);
  });

  it('is counted on its own in the overview', async () => {
    transact({ label: 'Archive' }, (tx) => setConceptsArchived(tx, [slots.id], true));
    const { counts, topics } = await read(getOverview());
    expect(counts).toMatchObject({ concepts: 2, archivedConcepts: 1, archivedQuestions: 0 });
    expect(topics).toEqual([expect.objectContaining({ concepts: 1 })]);
  });
});

describe('a text', () => {
  const colored = markdownToBlocks('Red').map((block) => ({
    ...block,
    props: { textColor: 'red' },
  }));

  it.each([
    ['everything is there', markdownToBlocks('```\na\n\n\nb\n```'), true],
    ['something is missing', colored, false],
  ])('comes as Markdown that says when %s', async (_, blocks, isComplete) => {
    const documentId = createDocument('cpt_1', blocks);
    const answerDocumentId = createDocument('qst_1', blocks);
    const concept = addConcept('Loss', { documentId });
    const question = addQuestion('What is lost?', { answerDocumentId });

    const about = { follows: 'as Markdown', isComplete };
    expect((await read(getRecord({ id: concept.id }))).document).toEqual(about);
    expect((await read(getRecord({ id: question.id }))).answer).toEqual(about);
    expect((await read(getRecord({ id: documentId }))).text).toEqual(about);
    expect((await read(getRecord({ id: documentId, raw: true }))).blocks).toEqual(blocks);
  });

  it('is null when nothing was written', async () => {
    expect((await read(getRecord({ id: redis.id }))).document).toBeNull();
  });
});
