import { describe, expect, it } from 'vitest';
import type { Board, BoardNode, Concept } from '../entities';
import { conceptsOnHighBoards, whatGoes, type Contents } from './tidying';

const board = (id: string, priority: Board['priority'], ...drawingIds: string[]) =>
  ({ id, priority, drawingIds }) as unknown as Board;
const node = (boardId: string, conceptId: string) =>
  ({ id: `${boardId}-${conceptId}`, boardId, conceptId }) as BoardNode;
const concept = (id: string, priority: Concept['priority'] = 'medium') =>
  ({ id, priority }) as Concept;

const idsOf = (contents: Contents) => {
  const { boards, concepts } = whatGoes(contents);
  return [...boards, ...concepts].map(({ id }) => id);
};

describe('cleaning up', () => {
  const contents: Contents = {
    boards: [
      board('high', 'high'),
      board('drawn', 'high', 'drw_high'),
      board('medium', 'medium'),
      board('low', 'low', 'drw_low'),
    ],
    nodes: [node('high', 'on high'), node('high', 'on both'), node('low', 'on both')],
    concepts: [
      ...['on high', 'on both', 'linked', 'linked elsewhere', 'alone'].map((id) => concept(id)),
      concept('important', 'high'),
      concept('unimportant', 'low'),
    ],
    linked: new Map([
      ['drw_high', ['linked', 'gone already']],
      ['drw_low', ['linked elsewhere']],
    ]),
  };

  it('keeps High boards, what is on them or linked from their shapes, and High concepts', () => {
    const boards = ['medium', 'low'];
    const concepts = ['linked elsewhere', 'alone', 'unimportant'];
    expect(idsOf(contents)).toEqual([...boards, ...concepts]);
  });

  it('takes away the same whether the concepts were marked before or not', () => {
    const needed = conceptsOnHighBoards(contents);
    const concepts = contents.concepts.map((one) =>
      needed.has(one.id) ? concept(one.id, 'high') : one,
    );
    expect(idsOf({ ...contents, concepts })).toEqual(idsOf(contents));
  });

  it('keeps what was marked when its board is not High any more', () => {
    const boards = contents.boards.map(({ id }) => board(id, 'low'));
    const concepts = [concept('on high', 'high'), concept('on both')];
    const goes = ['high', 'drawn', 'medium', 'low', 'on both'];
    expect(idsOf({ ...contents, boards, concepts })).toEqual(goes);
  });

  it('takes away everything when nothing is High', () => {
    const boards = [board('a', 'low')];
    expect(idsOf({ boards, nodes: [], concepts: [concept('b')], linked: new Map() })).toEqual([
      'a',
      'b',
    ]);
  });
});
