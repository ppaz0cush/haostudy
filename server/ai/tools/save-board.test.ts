import { beforeEach, describe, expect, it } from 'vitest';
import type { BoardDetail } from '../../boards/schema';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

let program: Program;
let ai: Writer;
let a: string;
let b: string;
let c: string;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  a = await program.create('/concepts', { title: 'Khoá phân tán' });
  b = await program.create('/concepts', { title: 'B' });
  c = await program.create('/concepts', { title: 'C' });
});

const save = (board: object) =>
  ai.use<{ id: string; version: string; concepts: number; url: string }>('save_board', board);
const read = (id: string) =>
  program.ask<BoardDetail>('GET', `/boards/${id}?include=nodes,connections`);
const placesOf = async (id: string) =>
  Object.fromEntries((await read(id)).nodes!.map(({ conceptId, x, y }) => [conceptId, { x, y }]));

it('creates a board that is arranged by the direction of the connections', async () => {
  await program.create('/connections', { sourceId: b, targetId: a });
  const board = await save({ name: 'Bảng 🧩', nodes: [{ conceptId: a }, { conceptId: b }] });
  expect(board).toMatchObject({ concepts: 2, url: `http://localhost/boards/${board.id}` });
  const places = await placesOf(board.id);
  expect(places[b]!.y).toBeLessThan(places[a]!.y);
});

it('places, moves and takes off concepts in one step, and leaves the rest where it is', async () => {
  const connectionId = await program.create('/connections', { sourceId: a, targetId: c });
  const { id, version } = await save({
    name: 'Mine',
    nodes: [
      { conceptId: a, x: 10, y: 20, width: 200, height: 60, color: 'red' },
      { conceptId: b, x: 400, y: 20 },
    ],
  });
  const answer = await save({
    id,
    version,
    name: 'Renamed',
    nodes: [{ conceptId: a, x: 50, y: 20 }, { conceptId: c }],
    removeConceptIds: [b],
    hiddenConnectionIds: [connectionId],
  });
  expect(answer).toMatchObject({ id, name: 'Renamed', concepts: 2 });
  expect(await ai.steps()).toBe(2);
  const board = await read(id);
  expect(board.connections).toEqual([]);
  expect(board.nodes).toHaveLength(2);
  expect(board.nodes).toContainEqual(
    expect.objectContaining({ conceptId: a, x: 50, y: 20, width: 200, color: 'red' }),
  );
  expect((await placesOf(id))[c]!.y).toBeGreaterThan(80);
  expect((await program.ask('GET', `/concepts/${b}`)).id).toBe(b);
});

it('puts a whole board in order when it is asked to, and keeps its corner and the sizes', async () => {
  await program.create('/connections', { sourceId: b, targetId: a });
  await program.create('/connections', { sourceId: a, targetId: c });
  const { id } = await save({
    name: 'Mine',
    nodes: [
      { conceptId: a, x: 500, y: -40, width: 300, height: 90, color: 'red' },
      { conceptId: b, x: 510, y: 0 },
    ],
  });
  expect((await save({ id, nodes: [{ conceptId: c }], arrange: true })).concepts).toBe(3);
  const places = await placesOf(id);
  expect(Math.min(...Object.values(places).map(({ x }) => x))).toBe(500);
  expect(places[b]!.y).toBe(-40);
  expect(places[a]!.y).toBeGreaterThan(places[b]!.y + 40);
  expect(places[c]!.y).toBeGreaterThan(places[a]!.y + 90);
  expect((await read(id)).nodes).toContainEqual(
    expect.objectContaining({ conceptId: a, width: 300, height: 90, color: 'red' }),
  );
});

it('changes nothing when a part of it is wrong, or when somebody was faster', async () => {
  const { id, version } = await save({ name: 'Mine', nodes: [{ conceptId: a, x: 10, y: 20 }] });
  const wrong: [object, string][] = [
    [{ nodes: [{ conceptId: 'cpt_no' }] }, 'nodes: there is no concept "cpt_no"'],
    [{ removeConceptIds: [b] }, `"${b}" is not on`],
    [{ topicIds: ['top_no'] }, 'topicIds: there is no topic'],
    [{ nodes: [{ conceptId: a }, { conceptId: a }] }, 'nodes'],
  ];
  for (const [part, message] of wrong) {
    expect((await save({ id, version, name: 'Wrong', ...part })).error).toContain(message);
  }
  expect((await save({ id: 'brd_no', name: 'x' })).error).toContain('no board "brd_no"');
  expect((await save({ nodes: [{ conceptId: a }] })).error).toContain('name');

  await program.ask('PATCH', `/boards/${id}`, { description: 'Written by the user' });
  const late = await save({ id, version, nodes: [{ conceptId: a, x: 900, y: 0 }] });
  expect(late.error).toContain('changed');
  expect(await read(id)).toMatchObject({
    name: 'Mine',
    description: 'Written by the user',
    nodes: [{ conceptId: a, x: 10, y: 20 }],
  });
});

it('gives a board the lowest priority unless one is said, and finds it by its priority', async () => {
  const plain = await save({ name: 'Plain' });
  const urgent = await save({ name: 'Khẩn 🔥', priority: 'high' });
  expect((await read(plain.id)).priority).toBe('low');
  expect((await read(urgent.id)).priority).toBe('high');
  const named = async (priority: string[]) =>
    (
      await ai.use<{ items: { name: string }[] }>('list_records', {
        kind: 'boards',
        priority,
        job: undefined,
      })
    ).items.map(({ name }) => name);
  expect(await named(['high'])).toEqual(['Khẩn 🔥']);

  await save({ id: plain.id, version: plain.version, priority: 'medium' });
  expect(await named(['medium'])).toEqual(['Plain']);
  expect(await named(['low'])).toEqual([]);
  // What is not sent stays.
  const { version } = await read(urgent.id);
  await save({ id: urgent.id, version, name: 'Renamed' });
  expect(await named(['high'])).toEqual(['Renamed']);
});

describe('frames', () => {
  const framesOf = async (id: string) =>
    (await program.ask<BoardDetail>('GET', `/boards/${id}?include=nodes,frames`)).frames!;
  const contentOf = async (id: string) =>
    Object.fromEntries((await framesOf(id)).map(({ title, conceptIds }) => [title, conceptIds]));

  it('of a new board are arranged with what is in them, side by side with everything else', async () => {
    await program.create('/connections', { sourceId: b, targetId: a });
    const { id } = await save({
      name: 'Mới',
      nodes: [{ conceptId: a }, { conceptId: b }, { conceptId: c }],
      frames: [
        { title: 'Khoá 🔒', color: 'blue', conceptIds: [a] },
        { title: 'Rest', conceptIds: [b] },
      ],
    });
    expect(await contentOf(id)).toEqual({ 'Khoá 🔒': [a], Rest: [b] });
    const [first, second] = await framesOf(id);
    expect(first!.y + first!.height).toBeLessThanOrEqual(second!.y);
    expect((await read(id)).nodes!.find(({ conceptId }) => conceptId === c)!.frameId).toBeNull();
  });

  it('are drawn around concepts where they are, unless something else is there', async () => {
    const { id } = await save({
      name: 'Mine',
      nodes: [
        { conceptId: a, x: 0, y: 0 },
        { conceptId: b, x: 300, y: 0 },
        { conceptId: c, x: 600, y: 0 },
      ],
    });
    await save({ id, frames: [{ title: 'Near', conceptIds: [a, b] }] });
    expect(await placesOf(id)).toMatchObject({ [a]: { x: 0, y: 0 }, [b]: { x: 300, y: 0 } });
    await save({ id, frames: [{ title: 'Around the middle', conceptIds: [a, c] }] });
    expect(await contentOf(id)).toEqual({ Near: [b], 'Around the middle': [a, c] });
    const places = await placesOf(id);
    expect(places[b]).toEqual({ x: 300, y: 0 });
    expect(places[a]!.y).toBeGreaterThan(60);
  });

  it('change, take in more, give back and go in one call each, and undo takes all of it back', async () => {
    const { id } = await save({
      name: 'Mine',
      nodes: [
        { conceptId: a, x: 0, y: 0 },
        { conceptId: b, x: 900, y: 0 },
      ],
      frames: [{ title: 'One', x: -50, y: -50, width: 300, height: 150 }],
    });
    const [{ id: frameId } = { id: '' }] = await framesOf(id);
    await save({
      id,
      frames: [{ id: frameId, title: 'Two', color: 'green', x: 50, conceptIds: [b] }],
    });
    expect(await contentOf(id)).toEqual({ Two: [a, b] });
    expect((await placesOf(id))[a]).toEqual({ x: 100, y: 0 });
    await save({
      id,
      nodes: [
        { conceptId: a, frameId: null },
        { conceptId: c, frameId },
      ],
    });
    expect(await contentOf(id)).toEqual({ Two: [b, c] });
    const places = await placesOf(id);
    await save({ id, removeFrameIds: [frameId] });
    expect(await framesOf(id)).toEqual([]);
    expect(await placesOf(id)).toEqual(places);
  });

  it('refuse what does not fit, and say why', async () => {
    const { id } = await save({
      name: 'Mine',
      nodes: [{ conceptId: a, x: 0, y: 0 }],
      frames: [{ title: 'One', x: 500, y: 500 }],
    });
    const [{ id: frameId } = { id: '' }] = await framesOf(id);
    const refused = async (board: object) => (await ai.use('save_board', { id, ...board })).error;
    expect(await refused({ frames: [{ color: 'red' }] })).toContain('frames.0.title');
    expect(await refused({ frames: [{ title: 'X', conceptIds: [b] }] })).toContain('not on this');
    expect(await refused({ frames: [{ id: 'frm_none', title: 'X' }] })).toContain('no frame');
    expect(await refused({ nodes: [{ conceptId: a, x: 0, y: 0, frameId }] })).toContain('middle');
    expect(await contentOf(id)).toEqual({ One: [] });
  });
});
