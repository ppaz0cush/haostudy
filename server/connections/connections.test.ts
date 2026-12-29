import { beforeEach, describe, expect, it } from 'vitest';
import type { Deletion } from '../shared/deletion';
import { startProgram, type Program } from '../testing/program';
import type { ConnectionAnswer } from './schema';

let program: Program;
let [a, b, uses, partOf] = ['', '', '', ''];
beforeEach(async () => {
  program = await startProgram();
  a = await program.create('/concepts', { title: 'Cache-aside' });
  b = await program.create('/concepts', { title: 'Redis' });
  uses = await program.create('/connection-kinds', { name: 'uses', inverseName: 'used by' });
  partOf = await program.create('/connection-kinds', { name: 'part of', inverseName: 'has' });
});

const list = async (query = '') =>
  (await program.ask<{ items: ConnectionAnswer[] }>('GET', `/connections${query}`)).items;

it('reads like a sentence', async () => {
  const read = (id: string) => program.ask<ConnectionAnswer>('GET', `/connections/${id}`);
  expect(await read(await program.connect(a, b, uses))).toMatchObject({
    reads: 'Cache-aside uses Redis',
    directed: true,
  });
  expect(await read(await program.connect(a, b))).toMatchObject({
    reads: 'Cache-aside related to Redis',
    kindId: 'rlt_related',
    directed: false,
  });
});

it('is only drawn, changed and taken away by the user himself', async () => {
  const id = await program.connect(a, b, uses);
  const before = await list();
  const tried: [string, string, object?][] = [
    ['POST', '/connections', { sourceId: b, targetId: a }],
    ['PATCH', `/connections/${id}`, { label: 'often' }],
    ['DELETE', `/connections/${id}`],
  ];
  for (const [method, path, body] of tried) {
    expect((await program.ask(method, path, body)).error?.code, method).toBe('not_found');
  }
  expect(await list()).toEqual(before);
});

it('is found by its ends and its kind', async () => {
  const c = await program.create('/concepts', { title: 'Kafka' });
  await program.connect(a, b, uses);
  await program.connect(c, a, partOf);
  await program.connect(c, b, uses);
  const reads = async (query: string) => (await list(query)).map((item) => item.reads).toSorted();
  expect(await reads(`?conceptIds=${a}`)).toEqual([
    'Cache-aside uses Redis',
    'Kafka part of Cache-aside',
  ]);
  expect(await reads(`?conceptIds=${a}&kindIds=${uses}`)).toEqual(['Cache-aside uses Redis']);
});

describe('a kind', () => {
  it('that is deleted leaves its connections as "related to"', async () => {
    const used = await program.connect(a, b, uses);
    const answer = await program.ask<Deletion>('DELETE', `/connection-kinds/${uses}`);
    expect(answer).toEqual({
      deleted: [{ type: 'connection kind', id: uses }],
      changed: [{ type: 'connection', id: used }],
    });
    expect(await list()).toMatchObject([{ id: used, kindId: 'rlt_related' }]);
  });

  it('that everything else falls back to cannot be deleted', async () => {
    const answer = await program.ask('DELETE', '/connection-kinds/rlt_related');
    expect(answer.error?.message).toMatch(/has to exist/);
  });
});
