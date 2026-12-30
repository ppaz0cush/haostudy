import { beforeEach, describe, expect, it } from 'vitest';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';
import { TOOLS } from '.';
import { GONE } from './gone';

let program: Program;
let ai: Writer;
let conceptId: string;
let id: string;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  conceptId = await program.create('/concepts', { title: 'Kafka 🧩' });
  id = await program.makeBoard({ name: 'Bảng' }, [conceptId]);
});

const read = (of = id) =>
  program.ask<{ name: string; priority: string; version: string; nodes: object[] }>(
    'GET',
    `/boards/${of}`,
  );

it('changes what is said about a board, and leaves what is on it', async () => {
  const before = await read();
  const topicId = await program.create('/topics', { name: 'Kafka' });
  const change = { name: 'Hàng đợi', priority: 'high', description: 'Mô tả', topicIds: [topicId] };
  const answer = await ai.use('save_board', { id, version: before.version, ...change });
  expect(answer).toMatchObject({
    id,
    name: 'Hàng đợi',
    type: 'graph',
    url: `http://localhost/main/boards/${id}`,
  });
  expect(await read()).toMatchObject({ ...change, nodes: before.nodes });
  expect(await ai.steps()).toBe(1);
});

describe('what only the user draws', () => {
  it('is refused with a reason that the AI can tell him, whichever way it tries', async () => {
    const before = await read();
    const tried: [string, object][] = [
      ['save_board', { name: 'New one' }],
      ['save_board', { id, nodes: [{ conceptId, x: 1, y: 1 }] }],
      ['save_board', { id, arrange: true }],
      ['create_graph', { newBoard: 'Graph', concepts: [{ key: 'a', title: 'A' }] }],
      ['save_connections', { connections: [{ sourceId: conceptId, targetId: conceptId }] }],
      ['save_drawing', { into: conceptId, elements: [{ id: 'a', kind: 'box' }] }],
    ];
    for (const [tool, input] of tried) {
      const { error } = await ai.use(tool, input);
      expect(error, tool).toContain('Only the user makes boards');
      expect(error, tool).toContain('what he could draw or connect next');
    }
    expect(await read()).toEqual(before);
    expect(await ai.steps()).toBe(0);
    const boards = await program.ask<{ total: number }>('GET', '/boards');
    expect(boards.total).toBe(1);
  });

  it('has no tool that is still offered', () => {
    expect(TOOLS.map(({ name }) => name).filter((name) => GONE.has(name))).toEqual([]);
  });
});
