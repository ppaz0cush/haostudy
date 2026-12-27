import { beforeEach, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import type { SubpageAnswer } from './schema';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const titlesOn = async (id: string) =>
  (
    await program.ask<{ items: { title: string }[] }>('GET', `/concepts?subpageId=${id}&sort=title`)
  ).items.map(({ title }) => title);

it('a page has what was put on it, without what is only on one in it', async () => {
  const java = await program.create('/subpages', { of: 'concepts', name: 'Java' });
  const concurrency = await program.create('/subpages', {
    of: 'concepts',
    name: 'Concurrency',
    parentId: java,
  });
  await program.create('/concepts', { title: 'Heap', subpageIds: [java] });
  const pool = await program.create('/concepts', { title: 'Pool', subpageIds: [concurrency] });
  expect([await titlesOn(java), await titlesOn(concurrency)]).toEqual([['Heap'], ['Pool']]);

  await program.ask('PATCH', `/concepts/${pool}`, { subpageIds: [java, concurrency] });
  expect(await titlesOn(java)).toEqual(['Heap', 'Pool']);
  const { items } = await program.ask<{ items: SubpageAnswer[] }>('GET', '/subpages');
  expect(items.map(({ name, parentId }) => [name, parentId])).toEqual(
    expect.arrayContaining([
      ['Java', null],
      ['Concurrency', java],
    ]),
  );
});

it('there are two levels, however somebody asks for a third', async () => {
  const java = await program.create('/subpages', { of: 'concepts', name: 'Java' });
  const concurrency = await program.create('/subpages', {
    of: 'concepts',
    name: 'Concurrency',
    parentId: java,
  });
  const redis = await program.create('/subpages', { of: 'concepts', name: 'Redis' });
  const refused = { error: { code: 'inconsistent', message: expect.stringMatching(/two levels/) } };
  expect(
    await program.ask('POST', '/subpages', {
      of: 'concepts',
      name: 'Locks',
      parentId: concurrency,
    }),
  ).toMatchObject(refused);
  expect(await program.ask('PATCH', `/subpages/${java}`, { parentId: redis })).toMatchObject(
    refused,
  );
  expect(await program.ask('PATCH', `/subpages/${redis}`, { parentId: redis })).toMatchObject(
    refused,
  );
  expect(await program.ask('PATCH', `/subpages/${redis}`, { parentId: 'sub_nope' })).toMatchObject({
    error: { code: 'inconsistent', message: expect.stringMatching(/no subpage "sub_nope"/) },
  });
  expect(
    await program.ask('PATCH', `/subpages/${concurrency}`, {
      parentId: null,
      name: 'Threads',
      order: 0.5,
    }),
  ).toMatchObject({ parentId: null, name: 'Threads', order: 0.5 });
});

it('deleting a page keeps its concepts, and takes the pages in it along', async () => {
  const java = await program.create('/subpages', { of: 'concepts', name: 'Java' });
  const concurrency = await program.create('/subpages', {
    of: 'concepts',
    name: 'Concurrency',
    parentId: java,
  });
  const redis = await program.create('/subpages', { of: 'concepts', name: 'Redis' });
  const pool = await program.create('/concepts', {
    title: 'Pool',
    subpageIds: [concurrency, redis],
  });
  const { deleted, changed } = await program.ask<{ deleted: { id: string }[]; changed: object[] }>(
    'DELETE',
    `/subpages/${java}`,
  );
  expect(new Set(deleted.map(({ id }) => id))).toEqual(new Set([java, concurrency]));
  expect(changed).toEqual([{ type: 'concept', id: pool }]);
  expect(await program.ask('GET', `/concepts/${pool}`)).toMatchObject({ subpageIds: [redis] });
});

it('a page that is moved gets the place that was asked for', async () => {
  const java = await program.create('/subpages', { of: 'concepts', name: 'Java' });
  for (const name of ['Heap', 'Locks'])
    await program.create('/subpages', { of: 'concepts', name, parentId: java });
  const redis = await program.create('/subpages', { of: 'concepts', name: 'Redis', order: 0 });
  expect(
    await program.ask('PATCH', `/subpages/${redis}`, { parentId: java, order: 0 }),
  ).toMatchObject({ parentId: java, order: 0 });
});

it('asking for the concepts of a page without naming one is a mistake, not everything', async () => {
  await program.create('/concepts', { title: 'Heap' });
  expect(await program.ask('GET', '/concepts?subpageId=')).toMatchObject({
    error: { code: 'bad_request' },
  });
});

it('questions and boards have pages of their own, and nothing goes onto a page of another kind', async () => {
  const [questions, boards] = [
    await program.create('/subpages', { name: 'Java', of: 'questions' }),
    await program.create('/subpages', { name: 'Java', of: 'boards' }),
  ];
  const question = await program.create('/questions', { title: 'Why?', subpageIds: [questions] });
  await program.create('/questions', { title: 'Other' });
  const board = await program.create('/boards', { name: 'Overview', subpageIds: [boards] });
  await program.create('/boards', { name: 'Other' });
  expect(await program.ask('GET', `/questions?subpageId=${questions}`)).toMatchObject({
    items: [{ id: question }],
    total: 1,
  });
  expect(await program.ask('GET', `/boards?subpageId=${boards}`)).toMatchObject({
    items: [{ id: board }],
    total: 1,
  });
  const refused = { error: { code: 'inconsistent', message: expect.stringMatching(/is not for/) } };
  expect(
    await program.ask('PATCH', `/questions/${question}`, { subpageIds: [boards] }),
  ).toMatchObject(refused);
  expect(
    await program.ask('POST', '/boards', { name: 'B', subpageIds: [questions] }),
  ).toMatchObject(refused);
  expect(
    await program.ask('POST', '/subpages', { name: 'X', of: 'boards', parentId: questions }),
  ).toMatchObject({
    error: { message: expect.stringMatching(/two levels/) },
  });
  const { changed } = await program.ask<{ changed: object[] }>('DELETE', `/subpages/${boards}`);
  expect(changed).toEqual([{ type: 'board', id: board }]);
});
