import { beforeEach, expect, it, vi } from 'vitest';
import { createTopic, deleteTopic } from '@/domain';
import {
  createNewBoard,
  createNewConcept,
  createNewQuestion,
  setNewRecordDefaults,
  useNewRecordDefaults,
} from './new-records';
import { transact } from './transactions';

const KEY = 'haostudy:new-record-defaults';
const concept = (topicIds?: string[]) =>
  transact({ label: 'Create' }, (tx) => createNewConcept(tx, { title: 'Kafka', topicIds }));
const addTopic = (name: string) =>
  transact({ label: 'Topic' }, (tx) => createTopic(tx, { name, color: 'red' })).id;

beforeEach(() => useNewRecordDefaults.setState(useNewRecordDefaults.getInitialState(), true));

it('is new and of low priority until the user chooses something', () => {
  expect(concept()).toMatchObject({ status: 'new', priority: 'low', topicIds: [] });
});

it('gives each kind of record its own defaults', () => {
  const java = addTopic('Java');
  setNewRecordDefaults('questions', { status: 'learning', confidence: 2 });
  setNewRecordDefaults('boards', { priority: 'high', topicIds: [java] });
  const question = transact({ label: 'Create' }, (tx) => createNewQuestion(tx, { title: 'Why?' }));
  const board = transact({ label: 'Create' }, (tx) => createNewBoard(tx, { name: 'Map' }));
  expect(question).toMatchObject({
    status: 'learning',
    priority: 'medium',
    confidence: 2,
    lastReviewedAt: null,
    reviewCount: 0,
  });
  expect(board).toMatchObject({ priority: 'high', topicIds: [java] });
  expect(concept()).toMatchObject({ status: 'new', topicIds: [] });
});

it('prefers the topics of the place, and leaves out a topic that was deleted', () => {
  const [java, redis] = [addTopic('Java'), addTopic('Redis')];
  setNewRecordDefaults('concepts', { topicIds: [java] });
  expect(concept([redis]).topicIds).toEqual([redis]);
  expect(concept([]).topicIds).toEqual([java]);
  transact({ label: 'Delete' }, (tx) => deleteTopic(tx, java));
  expect(concept().topicIds).toEqual([]);
});

it('ignores only what is damaged in the storage', async () => {
  const concepts = { status: 'unknown', priority: 'high', topicIds: [] };
  localStorage.setItem(KEY, JSON.stringify({ state: { concepts }, version: 1 }));
  vi.resetModules();
  const later = await import('./new-records');
  expect(later.useNewRecordDefaults.getState()).toMatchObject({
    concepts: { status: 'new', priority: 'high' },
    boards: { priority: 'low', topicIds: [] },
  });
});
