import { beforeEach, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import type { BoardDetail } from './schema';

let program: Program;
let concepts: string[];
let id: string;
beforeEach(async () => {
  program = await startProgram();
  concepts = [];
  for (const title of ['A', 'B', 'C']) {
    concepts.push(await program.create('/concepts', { title }));
  }
  id = await program.makeBoard({ name: 'Bảng 🧩' }, concepts.slice(0, 2));
});

const read = () => program.ask<BoardDetail>('GET', `/boards/${id}`);

it('is read with its concepts, where they are, and what connects them', async () => {
  const connection = await program.connect(concepts[0]!, concepts[1]!);
  await program.connect(concepts[0]!, concepts[2]!);
  expect(await read()).toMatchObject({
    type: 'graph',
    nodes: [
      { conceptId: concepts[0], title: 'A', x: 0, y: 0 },
      { conceptId: concepts[1], title: 'B', x: 300, y: 0 },
    ],
    frames: [],
    // The third concept is not on it.
    connections: [{ id: connection }],
  });
});

it('changes what is said about it, and nothing that is on it', async () => {
  const topicId = await program.create('/topics', { name: 'Kafka' });
  const before = await read();
  const change = { name: 'Renamed', priority: 'high', topicIds: [topicId], description: 'Mô tả' };
  expect(await program.ask('PATCH', `/boards/${id}`, change)).toMatchObject({ id, ...change });
  const after = await read();
  expect(after).toMatchObject(change);
  expect(after.nodes).toEqual(before.nodes);
  expect((await program.ask('PATCH', `/boards/${id}`, { topicIds: ['top_no'] })).error?.code).toBe(
    'inconsistent',
  );
});

it('is made and arranged by the user himself, also when a program has a key that may do the most', async () => {
  const [first] = concepts;
  const before = await read();
  const nodes = [{ conceptId: first, x: 900, y: 900 }];
  const refused: [string, string, object?][] = [
    ['POST', '/boards', { name: 'Mine' }],
    ['POST', `/boards/${id}/nodes`, { nodes: [{ conceptId: concepts[2] }] }],
    ['PATCH', `/boards/${id}/nodes`, { nodes }],
    ['DELETE', `/boards/${id}/nodes/${first}`],
    ['POST', `/boards/${id}/frames`, { frames: [{ title: 'Frame' }] }],
    ['PATCH', `/boards/${id}`, { hiddenConnectionIds: [] }],
    ['PATCH', `/boards/${id}`, { nodes }],
    ['POST', '/drawings', { into: first, elements: [{ id: 'a', kind: 'box' }] }],
    ['PATCH', '/drawings/drw_1', { elements: [{ id: 'a', kind: 'box' }] }],
  ];
  for (const [method, path, body] of refused) {
    const { error } = await program.ask(method, path, body);
    expect(['not_found', 'bad_request'], `${method} ${path}`).toContain(error?.code);
  }
  expect(await read()).toEqual(before);
  expect(await program.ask('GET', '/boards')).toMatchObject({ total: 1 });
});

it('is deleted without its concepts', async () => {
  await program.ask('DELETE', `/boards/${id}`);
  expect((await read()).error?.code).toBe('not_found');
  expect(await program.ask('GET', '/concepts')).toMatchObject({ total: 3 });
});
