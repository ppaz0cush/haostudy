import { beforeEach, describe, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import type { BoardDetail, NodeAnswer, NodesAnswer } from './schema';

let program: Program;
let concepts: string[];
beforeEach(async () => {
  program = await startProgram();
  concepts = await Promise.all(
    ['A', 'B', 'C', 'D'].map((title) => program.create('/concepts', { title })),
  );
});

const read = (id: string) => program.ask<BoardDetail>('GET', `/boards/${id}`);
const overlap = (a: NodeAnswer, b: NodeAnswer) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const overlapping = (nodes: readonly NodeAnswer[]) =>
  nodes.flatMap((a, index) => nodes.slice(index + 1).filter((b) => overlap(a, b)));

it('arranges its concepts so that none covers another', async () => {
  await program.create('/connections', { sourceId: concepts[0], targetId: concepts[1] });
  const id = await program.create('/boards', {
    name: 'Board',
    nodes: concepts.map((conceptId) => ({ conceptId })),
  });
  const { nodes, connections } = await read(id);
  expect(nodes!.map(({ title }) => title).toSorted()).toEqual(['A', 'B', 'C', 'D']);
  expect(overlapping(nodes!)).toEqual([]);
  expect(connections).toHaveLength(1);
});

it('arranges the first concepts of an empty board as well', async () => {
  await program.create('/connections', { sourceId: concepts[0], targetId: concepts[1] });
  const id = await program.create('/boards', { name: 'Board' });
  const { nodes } = await program.ask<NodesAnswer>('POST', `/boards/${id}/nodes`, {
    nodes: concepts.map((conceptId) => ({ conceptId })),
  });
  expect(nodes).toHaveLength(4);
  expect(overlapping(nodes)).toEqual([]);
});

describe('with an arrangement of the user', () => {
  let id: string;
  beforeEach(async () => {
    id = await program.create('/boards', {
      name: 'Board',
      nodes: [
        { conceptId: concepts[0], x: 10, y: 20, color: 'red' },
        { conceptId: concepts[1], x: 300, y: 20 },
      ],
    });
  });
  const nodes = async () => (await read(id)).nodes!;

  it('puts more concepts where nothing is, and moves nothing', async () => {
    const before = await nodes();
    const added = await program.ask<NodesAnswer>('POST', `/boards/${id}/nodes`, {
      nodes: [{ conceptId: concepts[0], x: 900, y: 900 }, { conceptId: concepts[2] }],
    });
    expect(added.nodes).toHaveLength(2);
    const after = await nodes();
    expect(after).toEqual(expect.arrayContaining(before));
    expect(after).toHaveLength(3);
    expect(overlapping(after)).toEqual([]);
  });

  it('changes what is sent for a concept', async () => {
    const [first, second] = await nodes();
    await program.ask('PATCH', `/boards/${id}/nodes`, {
      nodes: [{ conceptId: concepts[0], x: -50 }],
    });
    expect(await nodes()).toEqual([{ ...first, x: -50 }, second]);
  });

  it('changes nothing at all when one of the concepts is not there', async () => {
    const before = await nodes();
    const answer = await program.ask('PATCH', `/boards/${id}/nodes`, {
      nodes: [
        { conceptId: concepts[0], x: -50 },
        { conceptId: concepts[3], x: 0 },
      ],
    });
    expect(answer.error?.message).toMatch(/is not on this board/);
    expect(await nodes()).toEqual(before);
  });

  it('removes a concept from the board and nowhere else', async () => {
    await program.ask('DELETE', `/boards/${id}/nodes/${concepts[0]}`);
    expect(await nodes()).toMatchObject([{ conceptId: concepts[1] }]);
    expect(await program.ask('GET', `/concepts/${concepts[0]}`)).toMatchObject({ title: 'A' });
  });

  it('does not show a connection that is hidden there', async () => {
    const connection = await program.create('/connections', {
      sourceId: concepts[0],
      targetId: concepts[1],
    });
    expect((await read(id)).connections).toMatchObject([{ id: connection }]);
    await program.ask('PATCH', `/boards/${id}`, { hiddenConnectionIds: [connection] });
    expect(await read(id)).toMatchObject({ connections: [], hiddenConnectionIds: [connection] });
  });

  it('is deleted without its concepts', async () => {
    await program.ask('DELETE', `/boards/${id}`);
    expect((await read(id)).error?.code).toBe('not_found');
    expect(await program.ask('GET', '/concepts')).toMatchObject({ total: 4 });
  });
});
