import { describe, expect, it } from 'vitest';
import type { Id } from '../entities';
import type { CollectionName, Collections } from '../transaction';
import {
  conceptsOn,
  describeNeed,
  onlyHere,
  type Leading,
  type Need,
  type Surroundings,
} from './only-here';

const nothing: Surroundings = {
  nodes: [],
  questions: [],
  topics: [],
  relationships: [],
  links: [],
};
const node = (boardId: Id, conceptId: Id) => ({ boardId, conceptId });
const connection = (sourceId: Id, targetId: Id) => ({ sourceId, targetId });
const link = (type: Leading['type'], id: Id, ...conceptIds: Id[]): Leading => ({
  type,
  id,
  conceptIds,
});

/** What becomes of the concepts "a", "b" and "c" when the board "gone" is deleted. */
function without(surroundings: Partial<Surroundings>, boardIds = ['gone'], ids = ['a', 'b', 'c']) {
  const nodes = boardIds.flatMap((board) => ids.map((id) => node(board, id)));
  const { going, staying } = onlyHere(boardIds, ids, {
    ...nothing,
    ...surroundings,
    nodes: [...nodes, ...(surroundings.nodes ?? [])],
  });
  const reasons = [...staying].map(([id, needs]) => [
    id,
    needs.map((need) => `${need.type} ${need.id}`),
  ]);
  return { going: going.join(''), staying: Object.fromEntries(reasons) };
}

describe('what is only on the boards that are deleted', () => {
  it('goes when nothing else needs it', () => {
    expect(without({})).toEqual({ going: 'abc', staying: {} });
  });

  it.each<[string, Partial<Surroundings>, string]>([
    ['on another board', { nodes: [node('other', 'a')] }, 'board other'],
    [
      'linked from a shape on another board',
      { links: [link('board', 'drawn', 'a')] },
      'board drawn',
    ],
    ['in a question', { questions: [{ id: 'q', conceptIds: ['x', 'a'] }] }, 'question q'],
    ['fundamental', { topics: [{ id: 't', fundamentalConceptIds: ['a'] }] }, 'topic t'],
    ['connected with something else', { relationships: [connection('a', 'x')] }, 'connection x'],
    ['connected from something else', { relationships: [connection('x', 'a')] }, 'connection x'],
    ['linked in the text of something else', { links: [link('text', 'x', 'a')] }, 'text x'],
    ['linked in an answer', { links: [link('answer', 'q', 'a')] }, 'answer q'],
    ['linked in an attempt', { links: [link('attempt', 'try', 'a')] }, 'attempt try'],
    ['linked in a template', { links: [link('template', 'tpl', 'a')] }, 'template tpl'],
  ])('stays when it is %s', (_, surroundings, reason) => {
    expect(without(surroundings)).toEqual({ going: 'bc', staying: { a: [reason] } });
  });

  it('names every reason once', () => {
    const relationships = [connection('a', 'x'), connection('x', 'a')];
    const questions = [{ id: 'q', conceptIds: ['a'] }];
    expect(without({ relationships, questions, nodes: [node('other', 'a')] }).staying).toEqual({
      a: ['board other', 'question q', 'connection x'],
    });
  });

  it('is not kept by a connection with a concept of the same boards, whether that one stays or not', () => {
    const relationships = [connection('a', 'b'), connection('c', 'b')];
    expect(without({ relationships }).going).toBe('abc');
    expect(without({ relationships, nodes: [node('other', 'b')] }).going).toBe('ac');
  });

  it('stays when a text that stays leads to it, however far away', () => {
    const links = [link('text', 'a', 'b'), link('text', 'b', 'c'), link('answer', 'q', 'a')];
    expect(without({ links })).toEqual({
      going: '',
      staying: { a: ['answer q'], b: ['text a'], c: ['text b'] },
    });
    expect(without({ links: links.slice(0, 2) }).going).toBe('abc');
  });

  it('goes when only texts that go lead to each other, and stays when one of them is needed', () => {
    const links = [
      link('text', 'a', 'a', 'b'),
      link('text', 'b', 'c'),
      link('text', 'c', 'a'),
      link('board', 'gone', 'a', 'b', 'c'),
    ];
    expect(without({ links })).toEqual({ going: 'abc', staying: {} });
    expect(without({ links, nodes: [node('other', 'c')] }).staying).toEqual({
      c: ['board other', 'text b'],
      a: ['text c'],
      b: ['text a'],
    });
  });

  it('goes when it is on several boards that are all deleted, and stays when one of them stays', () => {
    const links = [link('board', 'drawn', 'b')];
    expect(without({ links }, ['gone', 'drawn']).going).toBe('abc');
    expect(without({ links, nodes: [node('gone', 'a')] }, ['drawn'])).toEqual({
      going: 'bc',
      staying: { a: ['board gone'] },
    });
  });
});

it('finds the concepts of graphs and of drawings', () => {
  const boards = [
    { id: 'graph', drawingIds: [] },
    { id: 'drawn', drawingIds: ['drw'] },
    { id: 'empty', drawingIds: ['drw_unknown'] },
  ];
  const nodes = [node('graph', 'a'), node('other', 'b')];
  const linked = new Map([
    ['drw', ['a', 'c']],
    ['drw_other', ['d']],
  ]);
  expect([...conceptsOn(boards, nodes, linked)]).toEqual(['a', 'c']);
});

it('says in plain words why a concept stays', () => {
  const records: Partial<Record<CollectionName, object>> = {
    boards: { name: 'Payments\nand refunds' },
    concepts: { title: 'Queue', archivedAt: '2026-01-01T00:00:00.000Z' },
    questions: { title: 'Design Stripe', archivedAt: null },
    topics: { name: 'Money' },
    attempts: { questionId: 'q' },
    templates: { name: '' },
  };
  const get = <K extends CollectionName>(collection: K) => records[collection] as Collections[K];
  const say = (type: Need['type']) => describeNeed({ type, id: 'any' }, get);
  expect(say('board')).toBe('on board “Payments and refunds”');
  expect(say('question')).toBe('in question “Design Stripe”');
  expect(say('topic')).toBe('fundamental of topic “Money”');
  expect(say('connection')).toBe('connected with “Queue” (archived)');
  expect(say('text')).toBe('linked in the text of “Queue” (archived)');
  expect(say('answer')).toBe('linked in the answer to “Design Stripe”');
  expect(say('attempt')).toBe('linked in an attempt at “Design Stripe”');
  expect(say('template')).toBe('linked in template “(no title)”');
});
