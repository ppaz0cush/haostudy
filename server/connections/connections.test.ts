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

const connect = (content: object) =>
  program.ask<ConnectionAnswer>('POST', '/connections', { sourceId: a, targetId: b, ...content });
const list = async (query = '') =>
  (await program.ask<{ items: ConnectionAnswer[] }>('GET', `/connections${query}`)).items;

it('reads like a sentence', async () => {
  expect(await connect({ kindId: uses })).toMatchObject({
    reads: 'Cache-aside uses Redis',
    directed: true,
  });
  expect(await connect({})).toMatchObject({
    reads: 'Cache-aside related to Redis',
    kindId: 'rlt_related',
    directed: false,
  });
});

it('exists only once', async () => {
  const first = await connect({ kindId: uses });
  expect(await connect({ kindId: uses, label: 'again' })).toEqual(first);
  const loose = await connect({});
  const other = await connect({ sourceId: b, targetId: a });
  expect(other.id, 'without a direction both ways are the same').toBe(loose.id);
  expect(await list()).toHaveLength(2);
});

it('cannot connect a concept with itself or with nothing', async () => {
  expect((await connect({ targetId: a })).error?.message).toMatch(/with itself/);
  expect((await connect({ targetId: 'cpt_nope' })).error?.message).toMatch(/targetId.*cpt_nope/);
  expect((await connect({ kindId: 'rlt_nope' })).error?.message).toMatch(/kindId.*rlt_nope/);
  expect(await list()).toEqual([]);
});

it('takes over the direction of a new kind and can be turned around', async () => {
  const { id } = await connect({});
  const change = (content: object) =>
    program.ask<ConnectionAnswer>('PATCH', `/connections/${id}`, content);
  expect(await change({ kindId: uses })).toMatchObject({ id, directed: true });
  expect(await change({ reverse: true, label: 'often' })).toMatchObject({
    source: { id: b },
    target: { id: a },
    label: 'often',
  });
});

it('becomes one with another that says the same', async () => {
  const first = await connect({ kindId: uses });
  const second = await connect({ kindId: partOf });
  const board = await program.create('/boards', { name: 'Board' });
  await program.ask('PATCH', `/boards/${board}`, { hiddenConnectionIds: [second.id] });
  const answer = await program.ask('PATCH', `/connections/${second.id}`, { kindId: uses });
  expect(answer).toMatchObject({ id: first.id });
  expect(await list()).toHaveLength(1);
  expect(await program.ask('GET', `/boards/${board}`)).toMatchObject({ hiddenConnectionIds: [] });
});

it('is found by its ends and its kind', async () => {
  const c = await program.create('/concepts', { title: 'Kafka' });
  await connect({ kindId: uses });
  await connect({ sourceId: c, targetId: a, kindId: partOf });
  await connect({ sourceId: c, kindId: uses });
  const reads = async (query: string) => (await list(query)).map((item) => item.reads).toSorted();
  expect(await reads(`?conceptIds=${a}`)).toEqual([
    'Cache-aside uses Redis',
    'Kafka part of Cache-aside',
  ]);
  expect(await reads(`?conceptIds=${a}&kindIds=${uses}`)).toEqual(['Cache-aside uses Redis']);
});

describe('a kind', () => {
  it('that is deleted leaves its connections as "related to"', async () => {
    const used = await connect({ kindId: uses });
    const answer = await program.ask<Deletion>('DELETE', `/connection-kinds/${uses}`);
    expect(answer).toEqual({
      deleted: [{ type: 'connection kind', id: uses }],
      changed: [{ type: 'connection', id: used.id }],
    });
    expect(await list()).toMatchObject([{ id: used.id, kindId: 'rlt_related' }]);
  });

  it('that everything else falls back to cannot be deleted', async () => {
    const answer = await program.ask('DELETE', '/connection-kinds/rlt_related');
    expect(answer.error?.message).toMatch(/has to exist/);
  });
});
