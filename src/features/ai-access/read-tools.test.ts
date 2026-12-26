import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connection, createDocument, persistence, transact } from '@/data';
import { replaceEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { addConcept, addQuestion } from '@/data/testing';
import {
  createBoard,
  createTopic,
  markdownToBlocks,
  setConceptsArchived,
  setQuestionsArchived,
  updateTopic,
  type Concept,
  type Topic,
} from '@/domain';
import { getRecord, listRecords, search } from './read-tools';
import type { ReadableCollection, ToolContent } from './tools';

let topic: Topic;
let redis: Concept;
let slots: Concept;

beforeEach(() => {
  replaceEntities(emptySnapshot().collections);
  topic = transact({ label: 'Add topic' }, (tx) => createTopic(tx, { name: 'Databases' }));
  redis = addConcept('Redis', { topicIds: [topic.id] });
  slots = addConcept('Hash slots', { topicIds: [topic.id] });
});

const read = async (content: ToolContent[] | Promise<ToolContent[]>) => {
  const [first] = await content;
  return JSON.parse(first?.type === 'text' ? first.text : '') as Record<string, never>;
};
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

it('names everything that belongs to a topic, and marks what is archived', async () => {
  const old = addQuestion('Old?', { topicIds: [topic.id] });
  addQuestion('New?', { topicIds: [topic.id] });
  transact({ label: 'Change topic' }, (tx) =>
    updateTopic(tx, topic.id, { fundamentalConceptIds: [slots.id] }),
  );
  transact({ label: 'Archive' }, (tx) => {
    setQuestionsArchived(tx, [old.id], true);
    setConceptsArchived(tx, [slots.id], true);
  });
  const isArchived = { archivedAt: expect.any(String) };
  const isNotArchived = { archivedAt: null };
  expect(await read(getRecord({ id: topic.id }))).toMatchObject({
    name: 'Databases',
    fundamentals: [{ title: 'Hash slots', ...isArchived }],
    concepts: [
      { title: 'Redis', ...isNotArchived },
      { title: 'Hash slots', ...isArchived },
    ],
    questions: [
      { title: 'Old?', ...isArchived },
      { title: 'New?', ...isNotArchived },
    ],
    boards: [],
  });
});

it('returns the stored blocks of a text, which Markdown cannot always express', async () => {
  const blocks = markdownToBlocks('Red').map((block) => ({
    ...block,
    props: { textColor: 'red' },
  }));
  const id = createDocument('cpt_1', blocks);
  expect((await read(getRecord({ id, raw: true }))).blocks).toEqual(blocks);
});

describe('what the server is asked for', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is saved before', async () => {
    const order: string[] = [];
    vi.spyOn(persistence, 'flush').mockImplementation(async () => {
      await Promise.resolve();
      order.push('saved');
      return true;
    });
    const get = vi.spyOn(connection, 'get').mockImplementation(() => {
      order.push('asked');
      return Promise.resolve({ items: [] });
    });
    expect(await read(search({ query: 'a b', types: ['concept', 'board'] }))).toEqual({
      items: [],
    });
    expect(order).toEqual(['saved', 'asked']);
    expect(get).toHaveBeenCalledWith('/search?query=a+b&types=concept%2Cboard');
  });

  it('includes what mentions a concept', async () => {
    const mention = { type: 'question', id: 'qst_1', title: 'Design Ticketmaster' };
    vi.spyOn(persistence, 'flush').mockResolvedValue(true);
    vi.spyOn(connection, 'get').mockImplementation((path) =>
      Promise.resolve(
        path.startsWith('/mentions') ? { items: [mention] } : { title: 'Redis', topicIds: [] },
      ),
    );
    expect(await read(getRecord({ id: redis.id }))).toMatchObject({
      title: 'Redis',
      mentionedIn: [mention],
    });
  });

  it('says when something is missing because it could not be saved', async () => {
    vi.spyOn(persistence, 'flush').mockResolvedValue(false);
    const get = vi
      .spyOn(connection, 'get')
      .mockResolvedValue({ note: 'Of the user', topicIds: [] });
    const { note, notSaved } = await read(getRecord({ id: redis.id }));
    expect(note).toBe('Of the user');
    expect(notSaved).toContain('could not be saved');
    get.mockRejectedValue(new Error('There is no concept with this id'));
    await expect(getRecord({ id: redis.id })).rejects.toThrow('get_record with raw');
  });
});
