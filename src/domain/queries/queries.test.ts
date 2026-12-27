import { describe, expect, it } from 'vitest';
import type { Concept, Question, Relationship } from '../entities';
import { EMPTY_CONCEPT_FILTER, filterConcepts } from './concept-filter';
import {
  buildAdjacency,
  connectionsOf,
  exploreFrom,
  hiddenNeighbors,
  neighborhood,
  ownLabels,
} from './graph';
import { indexBy } from './indexes';
import { questionsForPractice, readinessOf } from './practice';
import { linksToInherit, type Conditions } from './conditions';
import { EMPTY_QUESTION_FILTER, filterQuestions } from './question-filter';
import { containsWords, isSameName, matchScore, rankByText } from './text';

const relationship = (sourceId: string, targetId: string, extra: Partial<Relationship> = {}) =>
  ({
    id: `${sourceId}-${targetId}`,
    sourceId,
    targetId,
    label: '',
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

  it('knows which connected concepts are not shown yet', () => {
    const shown = new Set(['b', 'c']);
    expect([...hiddenNeighbors(adjacency, 'c', (id) => shown.has(id))]).toEqual(['d', 'e']);
  });
});

it('indexBy finds everything that has a key', () => {
  const index = indexBy(['ab', 'bc', 'b'], (word) => word.split(''));
  expect(Object.fromEntries(index)).toEqual({ a: ['ab'], b: ['ab', 'bc', 'b'], c: ['bc'] });
});

describe('text search', () => {
  it('ignores case and accents, including Vietnamese', () => {
    expect(containsWords('Đồng bộ hóa dữ liệu', ['dong', 'du'])).toBe(true);
    expect(containsWords('Đồng bộ hóa dữ liệu', ['dong', 'kafka'])).toBe(false);
  });

  it('finds everything when nothing was typed', () => {
    expect(containsWords('Redis', [])).toBe(true);
  });

  it('ranks exact, prefix, word and substring matches in this order', () => {
    const titles = ['Redos', 'Predis client', 'Using Redis', 'Redis Cluster', 'Redis', 'Kafka'];
    expect(rankByText(titles, 'redis', (title) => title)).toEqual([
      'Redis',
      'Redis Cluster',
      'Using Redis',
      'Predis client',
      'Redos',
    ]);
    const words = ['A log for writing ahead', 'Write-Ahead Log', 'The write-ahead log'];
    expect(rankByText(words, 'log writ', (title) => title)).toHaveLength(3);
    expect(rankByText(words, 'write-ahead', (title) => title)).toEqual(words.slice(1));
    expect(rankByText(['Walrus', 'Write-Ahead Log', 'Firewall'], 'wal', String)).toEqual([
      'Walrus',
      'Write-Ahead Log',
      'Firewall',
    ]);
  });

  it('takes a line break for a space', () => {
    expect(matchScore('system design', 'System\nDesign')).toBe(100);
    expect(isSameName('System\n Design', 'system design')).toBe(true);
  });

  it('finds initials and forgives one typo', () => {
    expect(matchScore('llm', 'Large Language Model')).toBeGreaterThan(0);
    expect(matchScore('kafak', 'Kafka Broker')).toBe(0);
    expect(matchScore('kafkas', 'Kafka Broker')).toBeGreaterThan(0);
    expect(matchScore('redos', 'Redis')).toBeGreaterThan(0);
    expect(matchScore('jawa', 'Java')).toBeGreaterThan(0);
    expect(matchScore('awa', 'AWS')).toBe(0);
  });
});

describe('filters', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const question = (id: string, patch: Partial<Question>) =>
    ({
      id,
      title: id,
      note: '',
      topicIds: [],
      conceptIds: [],
      status: 'new',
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
    question('partitions', { topicIds: ['kafka'], priority: 'high', status: 'learning' }),
    question('old one', { topicIds: ['redis'], archivedAt: '2026-01-01T00:00:00Z' }),
  ];
  const match = (patch: object) =>
    filterQuestions(questions, { ...EMPTY_QUESTION_FILTER, ...patch }, now).map(({ id }) => id);

  it('combines properties with AND and values with OR', () => {
    expect(match({ topicIds: ['redis', 'kafka'], priorities: ['high'] })).toEqual([
      'persistence aof',
      'partitions',
    ]);
    expect(match({ statuses: ['learning', 'solid'] })).toEqual(['partitions']);
    expect(match({ statuses: ['new'], priorities: ['high'] })).toEqual(['persistence aof']);
  });

  it('finds what does not have a topic, what has none, and what has some', () => {
    const filed = [...questions, question('unfiled', {})];
    const find = (patch: object) =>
      filterQuestions(filed, { ...EMPTY_QUESTION_FILTER, ...patch }, now).map(({ id }) => id);
    expect(find({ topicIds: ['redis'], topicMatch: 'none' })).toEqual(['partitions', 'unfiled']);
    expect(find({ topicIds: ['db', 'kafka'], topicMatch: 'none' })).toEqual([
      'persistence rdb',
      'unfiled',
    ]);
    // What was chosen before does not matter, and nothing chosen excludes nothing.
    expect(find({ topicIds: ['redis'], topicMatch: 'empty' })).toEqual(['unfiled']);
    expect(find({ topicIds: ['redis'], topicMatch: 'filled' })).toHaveLength(3);
    expect(find({ topicMatch: 'none' })).toHaveLength(4);
  });

  it('finds a topic without the questions about one of its concepts', () => {
    const java = [
      question('volatile', { topicIds: ['java'] }),
      question('n+1', { topicIds: ['java'], conceptIds: ['hibernate'] }),
      question('acks', { topicIds: ['kafka'] }),
    ];
    const filter = {
      ...EMPTY_QUESTION_FILTER,
      topicIds: ['java'],
      conceptIds: ['hibernate'],
      conceptMatch: 'none' as const,
    };
    expect(filterQuestions(java, filter, now).map(({ id }) => id)).toEqual(['volatile']);
  });

  it('joins conditions with "and" and "or", in addition to the other filters', () => {
    const rule = (field: string, operator: string, value: unknown[] = [], muted = false) => ({
      field,
      operator,
      value,
      muted,
    });
    const find = (combinator: string, rules: object[], patch = {}) =>
      match({ advanced: { combinator, rules }, ...patch });
    const redis = rule('topics', 'any', ['redis']);
    const high = rule('priority', 'any', ['high']);
    const weak = rule('confidence', 'any', [1, 2]);
    expect(find('and', [redis, rule('topics', 'none', ['db'])])).toEqual(['persistence rdb']);
    expect(find('and', [redis, { combinator: 'or', rules: [high, weak] }])).toEqual([
      'persistence rdb',
      'persistence aof',
    ]);
    const both = { combinator: 'and', rules: [redis, weak] };
    const kafka = { combinator: 'and', rules: [rule('topics', 'any', ['kafka']), high] };
    expect(find('or', [both, kafka])).toEqual(['persistence rdb', 'partitions']);
    expect(find('or', [both, kafka], { statuses: ['learning'] })).toEqual(['partitions']);
    // What is switched off, half chosen or empty is no part of "or", where it would let everything through.
    const nothing = [
      rule('topics', 'any'),
      rule('words', 'any', [' ']),
      { ...redis, muted: true },
      { combinator: 'and', rules: [rule('status', 'any')] },
    ];
    expect(find('or', [...nothing, weak])).toEqual(['persistence rdb']);
    expect(find('or', nothing)).toHaveLength(3);
    // A number that is too large for a date must not break the page.
    expect(find('and', [rule('reviewed', 'none', [999_999_999])])).toHaveLength(3);
  });

  it('gives a new record what the filter asks of everything', () => {
    const rule = (operator: 'any' | 'none', ...value: string[]) =>
      ({ field: 'topics', operator, value, muted: false }) as const;
    const inherit = (combinator: 'and' | 'or', ...rules: Conditions['rules']) =>
      linksToInherit(['redis'], 'any', { combinator, rules }, 'topics');
    expect(inherit('and', rule('any', 'java', 'redis'), rule('none', 'db'))).toEqual([
      'redis',
      'java',
    ]);
    expect(inherit('or', rule('any', 'java'), rule('any', 'db'))).toEqual(['redis']);
    expect(inherit('and', { combinator: 'or', rules: [rule('any', 'java')] })).toEqual(['redis']);
    expect(inherit('and', { ...rule('any', 'java'), muted: true })).toEqual(['redis']);
  });

  it('treats unrated and never reviewed questions as needing review', () => {
    expect(match({ confidences: [0, 2] })).toEqual(['persistence rdb', 'partitions']);
    expect(match({ notReviewedForDays: 7 })).toEqual(['persistence aof', 'partitions']);
    // As a program says it that means "never". It must not break the page.
    expect(match({ notReviewedForDays: 999_999_999 })).toEqual(['partitions']);
  });

  it('finds the questions about a concept, and those without an answer', () => {
    const about = [
      question('with', { conceptIds: ['redis'], answerDocumentId: 'doc' }),
      question('without', { conceptIds: ['kafka', 'redis'] }),
      question('other', { conceptIds: ['kafka'] }),
    ];
    const find = (patch: object) =>
      filterQuestions(about, { ...EMPTY_QUESTION_FILTER, ...patch }, now).map(({ id }) => id);
    expect(find({ conceptIds: ['redis'] })).toEqual(['with', 'without']);
    expect(find({ answer: 'with' })).toEqual(['with']);
    expect(find({ answer: 'without' })).toEqual(['without', 'other']);
  });

  it('searches the note', () => {
    const weak = question('design ticketmaster', { note: 'Forgot the flash sale' });
    const find = (text: string) => filterQuestions([weak], { ...EMPTY_QUESTION_FILTER, text }, now);
    expect(find('ticketmaster flash')).toEqual([weak]);
    expect(find('kafka')).toEqual([]);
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

describe('exploreFrom', () => {
  // The center knows a, b and c; a leads to d and e; c leads to f.
  const adjacency = buildAdjacency([
    relationship('center', 'a'),
    relationship('center', 'b'),
    relationship('center', 'c'),
    relationship('a', 'd'),
    relationship('a', 'e'),
    relationship('c', 'f'),
  ]);
  const explore = (options = {}) => {
    const { distances, total } = exploreFrom(adjacency, {
      centerId: 'center',
      depth: 1,
      ...options,
    });
    return { ids: [...distances.keys()], total };
  };

  it('adds the connections of expanded concepts to the surroundings', () => {
    expect(explore().ids).toEqual(['center', 'a', 'b', 'c']);
    expect(explore({ expandedIds: ['a'] }).ids).toEqual(['center', 'a', 'b', 'c', 'd', 'e']);
    // f was never shown, so expanding it has no effect.
    expect(explore({ expandedIds: ['f'] }).ids).toHaveLength(4);
  });

  it('leaves out hidden concepts and what is only reachable through them', () => {
    expect(explore({ depth: 2, hiddenIds: new Set(['a']) }).ids).toEqual(['center', 'b', 'c', 'f']);
  });

  it('keeps the center, what was asked for and the best connected concepts within the limit', () => {
    const { ids, total } = explore({ expandedIds: ['a'], limit: 4 });
    expect(total).toBe(6);
    expect(ids).toHaveLength(4);
    expect(ids.slice(0, 2)).toEqual(['center', 'a']);
  });
});

describe('labels that the user has written on connections', () => {
  const relationships = [
    relationship('a', 'b', { typeId: 'uses', label: 'Gọi tới 🙂' }),
    relationship('a', 'c', { typeId: 'uses', label: ' gọi tới 🙂' }),
    relationship('a', 'd', { typeId: 'causes', label: 'breaks' }),
    relationship('a', 'e', { typeId: 'causes' }),
    relationship('a', 'f', { typeId: 'uses', label: ' ' }),
  ];
  const found = (options = {}) =>
    connectionsOf(buildAdjacency(relationships), 'a', options).map(({ otherId }) => otherId);

  it('are listed once each, whatever their capitals, and only when they say something', () => {
    expect(ownLabels(relationships)).toEqual([
      { key: 'breaks', text: 'breaks' },
      { key: 'gọi tới 🙂', text: 'Gọi tới 🙂' },
    ]);
  });

  it('narrow the connections, and add to the chosen kinds', () => {
    expect(found({ labels: ['gọi tới 🙂'] })).toEqual(['b', 'c']);
    expect(found({ typeIds: ['causes'], labels: ['gọi tới 🙂'] })).toEqual(['b', 'c', 'd', 'e']);
    expect(found({ labels: ['gone'] })).toEqual([]);
    expect(found({ typeIds: [], labels: [] })).toHaveLength(5);
  });
});

describe('exploring from a question', () => {
  // The question is about a and b; a leads to b and c; d points at a.
  const adjacency = buildAdjacency([
    relationship('a', 'b'),
    relationship('a', 'c'),
    relationship('d', 'a'),
  ]);
  const explore = (options = {}) =>
    Object.fromEntries(
      exploreFrom(adjacency, {
        centerId: 'question',
        attachedIds: ['a', 'b'],
        depth: 1,
        ...options,
      }).distances,
    );

  it('starts with the concepts it is about and continues from there', () => {
    expect(explore()).toEqual({ question: 0, a: 1, b: 1 });
    expect(explore({ depth: 2 })).toEqual({ question: 0, a: 1, b: 1, c: 2, d: 2 });
    expect(explore({ expandedIds: ['a'] })).toEqual({ question: 0, a: 1, b: 1, c: 2, d: 2 });
  });

  it('applies filters to connections, not to what the question is about', () => {
    expect(explore({ depth: 2, direction: 'incoming' })).toEqual({ question: 0, a: 1, b: 1, d: 2 });
    expect(explore({ depth: 2, typeIds: ['causes'] })).toEqual({ question: 0, a: 1, b: 1 });
  });

  it('leaves out hidden and archived concepts', () => {
    expect(explore({ hiddenIds: new Set(['a']) })).toEqual({ question: 0, b: 1 });
    expect(explore({ isVisible: (id: string) => id !== 'b' })).toEqual({ question: 0, a: 1 });
  });
});

describe('practice', () => {
  const now = Date.parse('2026-06-30T00:00:00Z');
  const question = (id: string, extra: Partial<Question> = {}): Question => ({
    id,
    title: id,
    note: '',
    references: [],
    answerDocumentId: null,
    topicIds: ['redis'],
    subpageIds: [],
    conceptIds: [],
    status: 'new',
    priority: 'medium',
    difficulty: 'medium',
    confidence: null,
    lastReviewedAt: null,
    reviewCount: 0,
    archivedAt: null,
    datesSetAt: null,
    createdAt: '',
    updatedAt: '',
    ...extra,
  });
  const questions = [
    question('fluent', { confidence: 5, lastReviewedAt: '2026-06-29T00:00:00Z' }),
    question('weak', { confidence: 2, lastReviewedAt: '2026-06-20T00:00:00Z' }),
    question('weak, longer ago', { confidence: 2, lastReviewedAt: '2026-06-01T00:00:00Z' }),
    question('new'),
    question('important', { confidence: 4, priority: 'high', lastReviewedAt: '2026-06-28' }),
    question('kafka', { topicIds: ['kafka'], confidence: 1 }),
    question('archived', { archivedAt: '2026-01-01' }),
  ];
  const pick = (options: Partial<Parameters<typeof questionsForPractice>[1]>) =>
    questionsForPractice(
      questions,
      { topicIds: ['redis'], focus: 'all', order: 'weakest', ...options },
      { now, random: () => 0 },
    ).map(({ id }) => id);

  it('starts with unrated and weak questions, those reviewed longest ago first', () => {
    expect(pick({ focus: 'weak' })).toEqual(['new', 'weak, longer ago', 'weak']);
  });

  it('starts with the weakest or with those reviewed longest ago, as the user wants it', () => {
    const answers = ['fluent', 'important', 'weak', 'weak, longer ago'];
    expect(pick({ order: 'weakest' })).toEqual(['new', ...answers.toReversed()]);
    expect(pick({ order: 'oldest' })).toEqual([
      'new',
      'weak, longer ago',
      'weak',
      'important',
      'fluent',
    ]);
    const equal = [question('medium'), question('high', { priority: 'high' }), question('later')];
    const [first] = questionsForPractice(equal, {
      topicIds: [],
      focus: 'all',
      order: 'weakest',
    });
    expect(first?.id).toBe('high');
  });

  it('finds what was not reviewed lately and what is important', () => {
    expect(pick({ focus: 'stale', order: 'oldest' })).toEqual(['new', 'weak, longer ago']);
    expect(pick({ focus: 'important' })).toEqual(['important']);
  });

  it('uses every topic when none is chosen, and never archived questions', () => {
    const ids = pick({ topicIds: [], order: 'random' });
    expect(ids.toSorted()).toEqual(
      ['fluent', 'important', 'kafka', 'new', 'weak', 'weak, longer ago'].toSorted(),
    );
  });

  it('summarizes how well questions are known', () => {
    expect(readinessOf(questions.filter(({ id }) => id !== 'archived'))).toMatchObject({
      total: 6,
      weak: 4,
      byConfidence: { 0: 1, 1: 1, 2: 2, 3: 0, 4: 1, 5: 1 },
      lastReviewedAt: '2026-06-29T00:00:00Z',
    });
  });
});
