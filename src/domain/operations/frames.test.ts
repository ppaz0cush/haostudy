import { beforeEach, describe, expect, it } from 'vitest';
import { createRecordingTx, replaceEntities, useEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { ai, get, has, he, startWorking, takeBack } from '@/data/testing-jobs';
import { transact, undo } from '@/data/transactions';
import {
  addConceptToBoard,
  arrangeBoard,
  createBoard,
  createConcept,
  createFrame,
  deleteBoard,
  deleteFrames,
  forceLayout,
  frameOf,
  planArrangement,
  putInFrame,
  repairReferences,
  restoreEntry,
  updateBoardNodes,
  updateFrames,
  type Id,
  type Tx,
} from '..';

const run = <T>(operation: (tx: Tx) => T): T => transact({ label: 'test' }, operation);
const state = () => useEntities.getState();
const node = (id: Id) => state().boardNodes.get(id)!;
const frame = (id: Id) => state().boardFrames.get(id)!;
const isIn = (id: Id) => frameOf(node(id), state().boardFrames)?.id ?? null;
const at = (id: Id) => [node(id).x, node(id).y];

const SIZE = { width: 400, height: 300 };
const LOOK = { title: 'Khung 🖼️', color: 'blue' as const };

/** Two concepts in a frame at 0, 0, and one far to the right. */
const sample = (tx: Tx) => {
  const board = createBoard(tx, { name: 'Board' }).id;
  const put = (title: string, x: number, y: number) =>
    addConceptToBoard(tx, board, createConcept(tx, { title }).id, { x, y })!.id;
  const [a, b, far] = [put('A', 20, 20), put('B', 20, 120), put('Far', 1000, 0)];
  return { board, a, b, far, f: createFrame(tx, board, { ...LOOK, x: 0, y: 0, ...SIZE })!.id };
};

beforeEach(() => {
  replaceEntities(emptySnapshot().collections);
});

describe('a frame', () => {
  it('takes in what is inside when it is drawn, and what is put there later', () => {
    const { board, a, b, far, f } = run(sample);
    expect([a, b, far].map(isIn)).toEqual([f, f, null]);
    const added = run((tx) => {
      const { id } = createConcept(tx, { title: 'New' });
      return addConceptToBoard(tx, board, id, { x: 200, y: 200 })!.id;
    });
    run((tx) => updateBoardNodes(tx, board, [{ id: far, x: 100, y: 200 }]));
    run((tx) => updateBoardNodes(tx, board, [{ id: a, y: 900 }]));
    expect([added, far, a].map(isIn)).toEqual([f, f, null]);
  });

  it('moves with everything in it, in one step', () => {
    const { board, a, b, far, f } = run(sample);
    // It passes over the third one, which does not belong to it because of that.
    run((tx) => updateFrames(tx, board, [{ id: f, x: 900, y: -100 }]));
    expect([a, b, far].map(at)).toEqual([
      [920, -80],
      [920, 20],
      [1000, 0],
    ]);
    expect([a, b, far].map(isIn)).toEqual([f, f, null]);
    undo();
    expect([at(a), frame(f).x, isIn(a)]).toEqual([[20, 20], 0, f]);
  });

  it('has what is inside after it got another size, and moves nothing', () => {
    const { board, a, b, far, f } = run(sample);
    run((tx) => updateFrames(tx, board, [{ id: f, width: 1300, height: 80 }]));
    expect([a, b, far].map(isIn)).toEqual([f, null, f]);
    expect([a, b, far].map(at)).toEqual([
      [20, 20],
      [20, 120],
      [1000, 0],
    ]);
    undo();
    expect([a, b, far].map(isIn)).toEqual([f, f, null]);
  });

  it('does not take what is in another frame, and of two at a place the smaller one counts', () => {
    const { board, a, b, f } = run(sample);
    const small = run(
      (tx) => createFrame(tx, board, { ...LOOK, x: 0, y: 0, width: 220, height: 80 }, [a])!.id,
    );
    expect([a, b].map(isIn)).toEqual([small, f]);
    run((tx) => updateFrames(tx, board, [{ id: f, width: 500 }]));
    expect(isIn(a)).toBe(small);
    run((tx) => updateBoardNodes(tx, board, [{ id: b, x: 10, y: 10 }]));
    expect(isIn(b)).toBe(small);
  });

  it('leaves its concepts where they are when it is deleted, and undo gives them back', () => {
    const { board, a, b, f } = run(sample);
    run((tx) => deleteFrames(tx, board, [f]));
    expect([node(a).frameId, at(a), state().boardFrames.size]).toEqual([null, [20, 20], 0]);
    undo();
    expect([a, b].map(isIn)).toEqual([f, f]);
  });

  it('takes in what is inside when it returns, although nobody has noted that it was in it', () => {
    const { board, a, b, far, f } = run(sample);
    const before = frame(f);
    run((tx) => deleteFrames(tx, board, [f]));
    run((tx) => updateBoardNodes(tx, board, [{ id: b, x: 900 }]));
    run((tx) =>
      restoreEntry(tx, createRecordingTx(), [
        { collection: 'boardFrames', id: f, kind: 'delete', value: before },
      ]),
    );
    expect([a, b, far].map(isIn)).toEqual([f, null, null]);
  });

  it('goes with its board', () => {
    const { board, f } = run(sample);
    run((tx) => deleteBoard(tx, board));
    expect(state().boardFrames.size).toBe(0);
    undo();
    expect(frame(f).title).toBe(LOOK.title);
  });

  it('keeps a title, whatever is typed', () => {
    const { board, f } = run(sample);
    run((tx) => updateFrames(tx, board, [{ id: f, title: '  ' }]));
    expect(frame(f).title).toBe(LOOK.title);
  });
});

describe('without a place', () => {
  it('concepts go to free ones in the frame, which grows when it is full', () => {
    const { board, far, f } = run(sample);
    const more = run((tx) =>
      ['1', '2', '3', '4', '5'].map((title, index) => {
        const { id } = createConcept(tx, { title });
        return addConceptToBoard(tx, board, id, { x: 1000, y: 100 * (index + 1) })!.id;
      }),
    );
    run((tx) => putInFrame(tx, board, f, [far, ...more]));
    expect([far, ...more].map(isIn)).toEqual(Array(6).fill(f));
    expect(frame(f).height).toBeGreaterThan(300);
    const boxes = [...state().boardNodes.values()];
    const covers = boxes.flatMap((one, index) =>
      boxes
        .slice(index + 1)
        .filter(
          (other) =>
            Math.abs(one.x - other.x) < one.width && Math.abs(one.y - other.y) < one.height,
        ),
    );
    expect(covers).toEqual([]);
  });

  it('they leave to the nearest free one outside, and those that are there already do not move', () => {
    const { board, a, b, far, f } = run(sample);
    run((tx) => putInFrame(tx, board, f, [b]));
    run((tx) => putInFrame(tx, board, null, [a, far]));
    expect([a, b, far].map(isIn)).toEqual([null, f, null]);
    expect([at(b), at(far)]).toEqual([
      [20, 120],
      [1000, 0],
    ]);
    run((tx) => updateFrames(tx, board, [{ id: f, width: 401 }]));
    expect(isIn(a)).toBeNull();
  });
});

describe('two computers at once', () => {
  it('who was moved out of the frame, or stayed behind, is not in it', () => {
    const { board, a, b, f } = run(sample);
    // One has moved the frame with both, and the other one has moved the first, both of which are kept.
    run((tx) => updateFrames(tx, board, [{ id: f, x: 2000 }]));
    run((tx) => tx.update('boardNodes', a, { x: 20 }));
    expect([a, b].map(isIn)).toEqual([null, f]);
    run((tx) => updateFrames(tx, board, [{ id: f, x: 3000 }]));
    expect([node(a).x, node(b).x]).toEqual([20, 3020]);
  });

  it('a frame that somebody has deleted is forgotten, and one without a board goes', () => {
    const { board, a, f } = run(sample);
    const refs = [
      { collection: 'boardFrames', id: f },
      { collection: 'boardNodes', id: a },
    ] as const;
    run((tx) => {
      tx.remove('boardFrames', f);
      repairReferences(tx, refs);
    });
    expect(node(a).frameId).toBeNull();
    undo();
    run((tx) => {
      tx.remove('boards', board);
      repairReferences(tx, refs);
    });
    expect(state().boardFrames.size).toBe(0);
  });
});

describe('arranging', () => {
  it('keeps everybody in his frame, covers nothing and begins where the board did', () => {
    const { board, a, b, far, f } = run(sample);
    const empty = run((tx) => createFrame(tx, board, { ...LOOK, x: 50, y: 50, ...SIZE })!.id);
    const nodes = [...state().boardNodes.values()];
    const plan = planArrangement(
      nodes.map((one) => ({ ...one, frameId: isIn(one.id) })),
      [...state().boardFrames.values()],
      [
        { source: a, target: b },
        { source: a, target: far },
        { source: b, target: far },
      ],
    );
    expect(plan.inside.map(({ links }) => links)).toEqual([[{ source: a, target: b }]]);
    const insides = plan.inside.map(({ boxes, links }) => forceLayout(boxes, links));
    const outside = plan.outside(insides);
    // Both concepts are connected with the same one, which is one line from their frame.
    expect(outside.links).toEqual([{ source: f, target: far }]);
    run((tx) =>
      arrangeBoard(tx, board, plan.arranged(insides, forceLayout(outside.boxes, outside.links))),
    );
    expect([a, b, far].map(isIn)).toEqual([f, f, null]);
    const { width, height } = frame(empty);
    expect({ width, height }).toEqual(SIZE);
    const all = [frame(f), frame(empty), node(far)];
    expect(Math.min(...all.map(({ x }) => x))).toBe(0);
    for (const [index, one] of all.entries()) {
      for (const other of all.slice(index + 1)) {
        const apart =
          one.x + one.width <= other.x ||
          other.x + other.width <= one.x ||
          one.y + one.height <= other.y ||
          other.y + other.height <= one.y;
        expect(apart).toBe(true);
      }
    }
  });
});

describe('taking back what an AI has done', () => {
  beforeEach(startWorking);

  it('takes its frames away again, also from around older ones', () => {
    const { board, a, f } = he(sample);
    const added = ai((tx) =>
      createFrame(tx, board, { ...LOOK, x: 0, y: 0, width: 220, height: 80 }, [a]),
    )!.id;
    expect(isIn(a)).toBe(added);
    expect(takeBack().size).toBe(0);
    expect([isIn(a), has('boardFrames', added)]).toEqual([f, false]);
  });

  it('keeps a frame that he uses since', () => {
    const { board, far } = he(sample);
    const added = ai((tx) => createFrame(tx, board, { ...LOOK, x: 2000, y: 0, ...SIZE }))!.id;
    he((tx) => updateBoardNodes(tx, board, [{ id: far, x: 2100, y: 100 }]));
    expect(takeBack().size).toBe(1);
    expect(isIn(far)).toBe(added);
  });

  it('does not put a concept into the frame from before that he has moved within the new one', () => {
    const { board, a } = he(sample);
    const second = he((tx) => createFrame(tx, board, { ...LOOK, x: 2000, y: 0, ...SIZE }))!.id;
    ai((tx) => putInFrame(tx, board, second, [a]));
    he((tx) => updateBoardNodes(tx, board, [{ id: a, x: 2200, y: 200 }]));
    takeBack();
    expect([get('boardNodes', a).frameId, at(a)]).toEqual([second, [2200, 200]]);
  });

  it('takes a whole board with frames back, although he has moved things between them', () => {
    const { board, far, f } = ai(sample);
    he((tx) => putInFrame(tx, board, f, [far]));
    expect(takeBack().size).toBe(0);
    expect([state().boards.size, state().boardNodes.size, state().boardFrames.size]).toEqual([
      0, 0, 0,
    ]);
  });

  it('brings a deleted frame back around its concepts', () => {
    const { board, a, b, f } = he(sample);
    ai((tx) => deleteFrames(tx, board, [f]));
    expect(takeBack().size).toBe(0);
    expect([a, b].map(isIn)).toEqual([f, f]);
  });
});
