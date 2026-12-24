import { describe, expect, it } from 'vitest';
import type { Concept, Question, Relationship } from '../entities';
import { EMPTY_CONCEPT_FILTER, filterConcepts } from './concept-filter';
import { buildAdjacency, neighborhood } from './graph';
import { EMPTY_QUESTION_FILTER, filterQuestions } from './question-filter';
import { containsWords, matchScore, rankByText } from './text';

const relationship = (sourceId: string, targetId: string, extra: Partial<Relationship> = {}) =>
  ({
    id: `${sourceId}-${targetId}`,
    sourceId,
    targetId,
    typeId: 'uses',
    directed: true,
    ...extra,
  }) as Relationship;

describe('neighborhood', () => {
  // a -> b -> c -> d, c -- e (undirected), x is unconnected
  const adjacency = buildAdjacency([
    relationship('a', 'b'),
    relationship('b', 'c'),
    relationship('c', 'd', { typeId: 'causes' }),
    relationship('c', 'e', { directed: false }),
  ]);
  const reach = (start: string, depth: number, options = {}) =>
    Object.fromEntries(neighborhood(adjacency, [start], depth, options));

  it('reports the shortest distance up to the depth', () => {
    expect(reach('b', 1)).toEqual({ b: 0, a: 1, c: 1 });
    expect(reach('b', 2)).toEqual({ b: 0, a: 1, c: 1, d: 2, e: 2 });
  });

  it('follows one direction and crosses undirected connections both ways', () => {
    expect(reach('b', 3, { direction: 'incoming' })).toEqual({ b: 0, a: 1 });
    expect(reach('e', 2, { direction: 'incoming' })).toEqual({ e: 0, c: 1, b: 2 });
  });

  it('filters by relationship type and visibility', () => {
    expect(reach('c', 1, { typeIds: ['causes'] })).toEqual({ c: 0, d: 1 });
    expect(reach('a', 3, { isVisible: (id: string) => id !== 'c' })).toEqual({ a: 0, b: 1 });
  });
});

describe('text search', () => {
  it('ignores case and accents, including Vietnamese', () => {
    expect(containsWords('Đồng bộ hóa dữ liệu', ['dong', 'du'])).toBe(true);
  });

  it('ranks exact, prefix, word and substring matches in this order', () => {
    const titles = ['Predis client', 'Using Redis', 'Redis Cluster', 'Redis', 'Kafka'];
    expect(rankByText(titles, 'redis', (title) => title)).toEqual([
      'Redis',
      'Redis Cluster',
      'Using Redis',
      'Predis client',
    ]);
  });

  it('finds initials and forgives one typo', () => {
    expect(matchScore('llm', 'Large Language Model')).toBeGreaterThan(0);
    expect(matchScore('kafak', 'Kafka Broker')).toBe(0);
    expect(matchScore('kafkas', 'Kafka Broker')).toBeGreaterThan(0);
    expect(matchScore('redos', 'Redis')).toBeGreaterThan(0);
  });
});

describe('filters', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const question = (id: string, patch: Partial<Question>) =>
    ({
      id,
      title: id,
      topicIds: [],
      conceptIds: [],
      priority: 'medium',
      difficulty: 'medium',
      confidence: null,
      lastReviewedAt: null,
      answerDocumentId: null,
      archivedAt: null,
      ...patch,
    }) as unknown as Question;
  const questions = [
    question('persistence rdb', {
      topicIds: ['redis'],
      confidence: 2,
      lastReviewedAt: '2026-12-19T00:00:00Z',
    }),
    question('persistence aof', {
      topicIds: ['redis', 'db'],
      priority: 'high',
      lastReviewedAt: '2026-11-01T00:00:00Z',
      confidence: 4,
    }),
    question('partitions', { topicIds: ['kafka'], priority: 'high' }),
    question('old one', { topicIds: ['redis'], archivedAt: '2026-01-01T00:00:00Z' }),
  ];
  const match = (patch: object) =>
    filterQuestions(questions, { ...EMPTY_QUESTION_FILTER, ...patch }, now).map(({ id }) => id);

  it('combines properties with AND and values with OR', () => {
    expect(match({ topicIds: ['redis', 'kafka'], priorities: ['high'] })).toEqual([
      'persistence aof',
      'partitions',
    ]);
  });

  it('treats unrated and never reviewed questions as needing review', () => {
    expect(match({ confidences: [0, 2] })).toEqual(['persistence rdb', 'partitions']);
    expect(match({ notReviewedForDays: 7 })).toEqual(['persistence aof', 'partitions']);
  });

  it('shows archived items only on request', () => {
    expect(match({ archived: true })).toEqual(['old one']);
  });

  it('finds isolated concepts and searches the description', () => {
    const concepts = [
      { id: 'a', title: 'Redis', description: 'in-memory', topicIds: [], archivedAt: null },
      { id: 'b', title: 'Valkey', description: 'fork of redis', topicIds: [], archivedAt: null },
    ] as unknown as Concept[];
    const isConnected = (id: string) => id === 'a';
    const find = (patch: object) =>
      filterConcepts(concepts, { ...EMPTY_CONCEPT_FILTER, ...patch }, isConnected).map(
        ({ id }) => id,
      );
    expect(find({ connections: 'isolated' })).toEqual(['b']);
    expect(find({ text: 'fork' })).toEqual(['b']);
  });
});
