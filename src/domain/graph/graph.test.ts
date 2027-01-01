import { beforeEach, describe, expect, it } from 'vitest';
import { selectAdjacency } from '@/data';
import { replaceEntities, useEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import { transact } from '@/data/transactions';
import type { JsonValue } from '../entities';
import {
  addArrow,
  addFrame,
  addFrameAround,
  addNode,
  alignedPlaces,
  changeGraph,
  copyPart,
  createConcept,
  createNode,
  createRelationship,
  ensureFallbackRelationshipType,
  findFrame,
  findNode,
  hiddenLinesOn,
  linesOn,
  moveIntoFrame,
  moveTo,
  noteOfLine,
  pastePart,
  pointTo,
  readGraph,
  removeFrom,
  resizeFrame,
  setHidden,
  setNodeText,
  spreadPlaces,
  takeOffConcept,
  turnIntoLines,
  wordsOnGraph,
  writeGraph,
  type Graph,
  type GraphNode,
  type Id,
  type Tx,
} from '..';

const SIZE = { width: 100, height: 40 };
/** Called like its id, with its corner at this place. */
const node = (id: string, x = 0, y = 0, more: Partial<GraphNode> = {}): GraphNode =>
  Object.assign({ id, text: id, x, y, ...SIZE, shape: 'rounded' as const }, more);
const leading = (id: string, x = 0, y = 0) => node(id, x, y, { link: `/concepts/cpt_${id}` });
const graph = (...nodes: GraphNode[]): Graph => ({
  nodes,
  arrows: [],
  frames: [],
  hiddenLineIds: [],
});
const at = (on: Graph, id: string) => [findNode(on, id)!.x, findNode(on, id)!.y];
const LOOK = { title: 'Khung 🖼️', color: 'blue' } as const;

describe('what is on a graph', () => {
  it('is nothing until somebody has put something on it', () => {
    expect(writeGraph(readGraph(null))).toBeNull();
  });

  it('is the same after it was stored, also what only a later version knows', () => {
    const scene = {
      nodes: [
        { ...node('a', 1, -2), note: '- **Nhanh** 🚀', color: 'blue', emoji: '🎯' },
        { ...leading('b'), isNamed: true, frameId: 'f' },
      ],
      arrows: [
        { id: '1', from: 'a', to: 'b', text: 'vì sao?', typeId: 'rlt_uses', note: 'x', bend: 4 },
        { id: '2', from: 'a', to: 'gone', text: '' },
      ],
      frames: [{ id: 'f', ...LOOK, x: 0, y: 0, width: 300, height: 200, isLocked: true }],
      hiddenLineIds: ['rel_1'],
      background: 'dots',
    } as unknown as JsonValue;
    expect(writeGraph(readGraph(scene))).toEqual(scene);
  });

  it('can be shown when something of it is missing', () => {
    const { nodes, arrows, frames } = readGraph({
      nodes: [{ id: 'a' }],
      arrows: [{ id: '1', from: 'a', to: 'a' }],
      frames: [{ id: 'f' }],
    });
    expect(nodes).toMatchObject([{ id: 'a', text: '', x: 0, y: 0, shape: 'rounded' }]);
    expect(nodes[0]!.width * frames[0]!.width).toBeGreaterThan(0);
    expect(arrows[0]!.text).toBe('');
  });

  it('has all of its words for the search, also those of notes', () => {
    const on = graph(node('Bộ nhớ đệm 🚀', 0, 0, { note: 'Nhanh' }), node(' '));
    on.arrows.push({ id: '1', from: 'x', to: 'y', text: 'vì sao?', note: 'Chưa rõ' });
    addFrame(on, { ...LOOK, x: 900, y: 0, ...SIZE });
    expect(wordsOnGraph(on)).toBe('Khung 🖼️\nBộ nhớ đệm 🚀\nNhanh\nvì sao?\nChưa rõ');
  });
});

describe('changing a graph', () => {
  it('leaves every earlier state as it was', () => {
    const before = graph(node('a'), node('b', 200));
    const after = changeGraph(before, (copy) => {
      addArrow(copy, { from: 'a', to: 'b' });
      removeFrom(copy, ['a']);
    });
    expect([before.nodes.length, after.nodes.length]).toEqual([2, 1]);
    expect(after.arrows).toEqual([]);
  });

  it('draws one arrow in each direction, and none from something to itself or to nothing', () => {
    const on = graph(node('a'), node('b'));
    const first = addArrow(on, { from: 'a', to: 'b', text: 'vì' });
    expect(addArrow(on, { from: 'a', to: 'b' })).toBe(first);
    expect(addArrow(on, { from: 'b', to: 'a' })).not.toBeNull();
    expect(addArrow(on, { from: 'a', to: 'a' })).toBeNull();
    expect(addArrow(on, { from: 'a', to: 'gone' })).toBeNull();
    expect(on.arrows).toHaveLength(2);
  });

  it('calls a node like its concept only as long as he has written nothing else', () => {
    const [empty, same, other] = [node('', 0, 0), node('Redis'), node('Bộ nhớ đệm')];
    for (const one of [empty, same, other]) pointTo(one, '/concepts/cpt_1', 'Redis');
    expect([empty.isNamed, same.isNamed, other.isNamed]).toEqual([true, true, undefined]);
    expect([empty.text, other.text]).toEqual(['Redis', 'Bộ nhớ đệm']);
    setNodeText(same, 'In memory');
    expect(same).toMatchObject({ text: 'In memory', link: '/concepts/cpt_1' });
    expect(same.isNamed).toBeUndefined();
  });

  it('aligns along the edges and the middle, and spreads with the same space between', () => {
    const boxes = [node('a', 0, 0), { ...node('b', 50, 100), width: 200 }, node('c', 500, 30)];
    const xs = (how: 'left' | 'center' | 'right') => alignedPlaces(boxes, how).map(({ x }) => x);
    expect([xs('left'), xs('center'), xs('right')]).toEqual([
      [0, 0, 0],
      [250, 200, 250],
      [500, 400, 500],
    ]);
    expect(alignedPlaces(boxes, 'bottom').map(({ y }) => y)).toEqual([100, 100, 100]);
    // 600 wide with 400 taken, so there are 100 between each two.
    expect(spreadPlaces(boxes, 'across').map(({ x }) => x)).toEqual([0, 200, 500]);
  });
});

describe('frames', () => {
  const framed = () => {
    const on = graph(node('a', 20, 20), node('b', 200, 20), node('far', 900, 0));
    const { id } = addFrame(on, { ...LOOK, x: 0, y: 0, width: 400, height: 200 });
    return { on, id, isIn: (one: string) => findNode(on, one)!.frameId === id };
  };

  it('take along what is in them, and only that', () => {
    const { on, id } = framed();
    moveTo(on, [{ id, x: 100, y: 50 }]);
    expect([at(on, 'a'), at(on, 'far')]).toEqual([
      [120, 70],
      [900, 0],
    ]);
  });

  it('get what is put into them, and lose what is taken out', () => {
    const { on, isIn } = framed();
    moveTo(on, [
      { id: 'far', x: 50, y: 100 },
      { id: 'a', x: 700, y: 700 },
    ]);
    expect([isIn('far'), isIn('a'), isIn('b')]).toEqual([true, false, true]);
  });

  it('leave everything where it is when they get another size or go away', () => {
    const { on, id, isIn } = framed();
    resizeFrame(on, id, { x: 0, y: 0, width: 150, height: 200 });
    expect([isIn('a'), isIn('b')]).toEqual([true, false]);
    removeFrom(on, [id]);
    expect([at(on, 'a'), isIn('a'), on.frames.length]).toEqual([[20, 20], false, 0]);
  });

  it('are drawn around what is chosen, and grow for what is put into them', () => {
    const on = graph(node('a', 0, 0), node('b', 300, 200), node('c', 2000, 0));
    const frame = addFrameAround(on, ['a', 'b'], LOOK);
    expect(on.nodes.map(({ frameId }) => frameId === frame.id)).toEqual([true, true, false]);
    const { width, height } = frame;
    for (let count = 0; count < 20; count++) addNode(on, node(`n${count}`, 5000 + count * 200, 0));
    moveIntoFrame(
      on,
      frame.id,
      [...Array(20).keys()].map((count) => `n${count}`),
    );
    const grown = findFrame(on, frame.id)!;
    expect(grown.width * grown.height).toBeGreaterThan(width * height);
    moveIntoFrame(on, null, ['a']);
    expect(findNode(on, 'a')!.frameId).toBeUndefined();
  });
});

describe('copying', () => {
  const none = new Map();
  const original = () => {
    const on = graph(node('a', 20, 20, { note: 'Nhanh' }), leading('b', 200, 20), node('c', 900));
    addFrame(on, { ...LOOK, x: 0, y: 0, width: 400, height: 200 });
    addArrow(on, { from: 'a', to: 'b', text: 'vì' });
    addArrow(on, { from: 'b', to: 'c' });
    return on;
  };

  it('takes along what is in a frame, notes, and the arrows between', () => {
    const on = original();
    const part = copyPart(on, [on.frames[0]!.id], none);
    const other = graph();
    const { added, present } = pastePart(other, part, { x: 0, y: 0 });
    expect([added.length, present]).toEqual([3, []]);
    expect(other.nodes).toMatchObject([{ text: 'a', note: 'Nhanh' }, { link: '/concepts/cpt_b' }]);
    expect(other.arrows).toMatchObject([
      { from: other.nodes[0]!.id, to: other.nodes[1]!.id, text: 'vì' },
    ]);
    expect(other.nodes.every(({ frameId }) => frameId === other.frames[0]!.id)).toBe(true);
    const ids = [...on.nodes, ...on.frames, ...on.arrows].map(({ id }) => id);
    expect(added.some((id) => ids.includes(id))).toBe(false);
  });

  it('covers nothing, and leaves a concept that is there already where it is', () => {
    const on = graph(node('a'), leading('b', 200));
    addArrow(on, { from: 'a', to: 'b' });
    const { added, present } = pastePart(on, copyPart(on, ['a', 'b'], none), { x: 50, y: 20 });
    expect(present).toEqual(['b']);
    expect(at(on, added[0]!)).not.toEqual(at(on, 'a'));
    expect(on.nodes).toHaveLength(3);
    expect(on.arrows.map(({ from, to }) => [from, to])).toEqual([
      ['a', 'b'],
      [added[0], 'b'],
    ]);
  });
});

describe('lines', () => {
  const run = <T>(operation: (tx: Tx) => T): T => transact({ label: 'test' }, operation);
  const adjacency = () => selectAdjacency(useEntities.getState());
  const lines = () => [...useEntities.getState().relationships.values()];
  let [a, b]: [Id, Id] = ['', ''];
  const to = (id: Id, x = 0) => node(id, x, 0, { link: `/concepts/${id}` });

  beforeEach(() => {
    replaceEntities(emptySnapshot().collections);
    [a, b] = run((tx) => {
      ensureFallbackRelationshipType(tx);
      return [createConcept(tx, { title: 'A' }).id, createConcept(tx, { title: 'B' }).id];
    });
  });

  it('appear by themselves between concepts, until they are hidden here', () => {
    const line = run((tx) => createRelationship(tx, { sourceId: a, targetId: b }))!;
    const on = graph(to(b, 300), to(a), node('text'));
    expect(linesOn(on, adjacency())).toEqual([{ relationship: line, from: a, to: b }]);
    setHidden(on, [line.id], true);
    expect([linesOn(on, adjacency()).length, hiddenLinesOn(on, adjacency()).length]).toEqual([
      0, 1,
    ]);
    // Another graph gets that along with the concepts.
    expect(copyPart(on, [a, b], adjacency()).hiddenLineIds).toEqual([line.id]);
    expect(copyPart(on, [a], adjacency()).hiddenLineIds).toEqual([]);
  });

  it('take the place of an arrow as soon as both of its ends are concepts', () => {
    const on = graph(to(a), node('b', 300), to('cpt_gone', 600));
    addArrow(on, { from: a, to: 'b', text: 'vì' })!.note = 'Chưa rõ 🤔';
    addArrow(on, { from: a, to: 'cpt_gone' });
    expect(run((tx) => turnIntoLines(tx, on))).toEqual([]);
    pointTo(findNode(on, 'b')!, `/concepts/${b}`, 'B');
    const [line] = run((tx) => turnIntoLines(tx, on));
    expect(line).toMatchObject({ sourceId: a, targetId: b, label: 'vì', directed: true });
    expect(noteOfLine(line!)).toBe('Chưa rõ 🤔');
    // The other one leads to something that is not there any more.
    expect(on.arrows).toMatchObject([{ to: 'cpt_gone' }]);
  });

  it('lose no words when two concepts are connected in this way already', () => {
    run((tx) => createRelationship(tx, { sourceId: a, targetId: b, label: 'nuôi' }));
    const on = graph(to(a), to(b, 300));
    setHidden(on, [lines()[0]!.id], true);
    on.arrows.push({ id: '1', from: a, to: b, text: 'vì', note: 'Chưa rõ' });
    run((tx) => turnIntoLines(tx, on));
    expect(lines()).toMatchObject([{ label: 'nuôi' }]);
    expect(noteOfLine(lines()[0]!)).toBe('vì\nChưa rõ');
    expect(linesOn(on, adjacency())).toHaveLength(1);
  });

  it('stay visible as arrows when one end is only text again, and come back with the concept', () => {
    run((tx) => createRelationship(tx, { sourceId: a, targetId: b, label: 'vì' }));
    const on = graph(to(a), to(b, 300));
    takeOffConcept(on, b, 'B mới', linesOn(on, adjacency()));
    expect(findNode(on, b)).toEqual(node(b, 300, 0, { text: 'B mới' }));
    expect(on.arrows).toMatchObject([{ from: a, to: b, text: 'vì' }]);
    expect(linesOn(on, adjacency())).toEqual([]);
    pointTo(findNode(on, b)!, `/concepts/${b}`, 'B');
    run((tx) => turnIntoLines(tx, on));
    expect([on.arrows.length, lines().length]).toEqual([0, 1]);
  });
});

it('a new node has its middle where it was asked for', () => {
  const { x, y, width, height } = createNode('Cache', { x: 100, y: 50 });
  expect([x + width / 2, y + height / 2]).toEqual([100, 50]);
});
