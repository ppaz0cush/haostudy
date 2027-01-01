import { beforeEach, describe, expect, it } from 'vitest';
import type { Deletion } from '../shared/deletion';
import { startProgram, type Program } from '../testing/program';
import type { ConceptAnswer, ConceptDetail } from './schema';

interface Titles {
  items: { title: string }[];
  total: number;
  next: number | null;
}

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const titles = async (query: string) =>
  (await program.ask<Titles>('GET', `/concepts?${query}`)).items.map(({ title }) => title);

it('is read with everything around it', async () => {
  const caching = await program.create('/topics', { name: 'Caching' });
  const aside = await program.create('/concepts', {
    title: 'Cache-aside',
    topicIds: [caching],
    document: { markdown: 'Read from the cache **first**.' },
  });
  const redis = await program.create('/concepts', { title: 'Redis' });
  await program.connect(aside, redis);

  expect(await program.ask<ConceptDetail>('GET', `/concepts/${aside}`)).toMatchObject({
    title: 'Cache-aside',
    type: 'idea',
    topics: [{ id: caching, name: 'Caching' }],
    document: { markdown: 'Read from the cache **first**.\n', isComplete: true },
    lines: [{ reads: 'Cache-aside related to Redis', target: { id: redis, title: 'Redis' } }],
  });
  const only = await program.ask<ConceptDetail>('GET', `/concepts/${redis}?include=lines`);
  expect(only.lines).toHaveLength(1);
  expect(only.document).toBeUndefined();
});

it('is deleted with its lines and results, and its text stays for the trash', async () => {
  const doomed = await program.create('/concepts', {
    title: 'Doomed',
    document: { markdown: 'Words that stay' },
  });
  const other = await program.create('/concepts', { title: 'Other' });
  const line = await program.connect(doomed, other);
  const result = await program.create(`/concepts/${doomed}/results`, { rating: 'good' });

  const { deleted } = await program.ask<Deletion>('DELETE', `/concepts/${doomed}`);
  expect(deleted).toHaveLength(3);
  expect(deleted).toEqual(
    expect.arrayContaining([
      { type: 'concept', id: doomed },
      { type: 'line', id: line },
      { type: 'result', id: result },
    ]),
  );
  expect(await program.ask('GET', `/concepts/${other}`)).toMatchObject({ lines: [] });
  expect(await program.ask('GET', `/documents/doc_${doomed}?format=text`)).toMatchObject({
    owner: null,
    text: 'Words that stay',
  });
});

it('says why a program cannot set the status, or what he has missed', async () => {
  const id = await program.create('/concepts', { title: 'Mine' });
  for (const [field, value] of [
    ['status', 'solid'],
    ['missed', 'Everything'],
  ] as const) {
    const { error } = await program.ask('PATCH', `/concepts/${id}`, { [field]: value });
    expect(error?.message).toContain(`body.${field}: `);
    expect(error?.message).toMatch(/only the user|Nobody but the user/i);
  }
});

it('has fields, which a program names as the user does', async () => {
  await program.create('/fields', {
    name: 'Level',
    holds: 'choices',
    choices: [{ name: 'hard' }, { name: 'easy' }],
  });
  const create = (value: string) =>
    program.ask<ConceptAnswer>('POST', '/concepts', {
      title: value,
      type: 'question',
      fields: [{ field: 'level', value: [value] }],
    });
  expect(await create('hard')).toMatchObject({
    type: 'question',
    fields: [{ name: 'Level', value: ['hard'] }],
  });
  expect((await create('odd')).error?.message).toContain('easy');
  const where = encodeURIComponent('[{"field":"Level","operator":"any","value":["hard"]}]');
  expect(await titles(`where=${where}`)).toEqual(['hard']);
});

describe('the list', () => {
  it('has pages', async () => {
    for (const title of ['A', 'B', 'C']) await program.create('/concepts', { title });
    const first = await program.ask<Titles>('GET', '/concepts?sort=title&limit=2');
    expect(first).toMatchObject({ items: [{ title: 'A' }, { title: 'B' }], total: 3, next: 2 });
    const last = await program.ask<Titles>('GET', '/concepts?sort=title&limit=2&offset=2');
    expect(last).toMatchObject({ items: [{ title: 'C' }], total: 3, next: null });
  });

  it('can be narrowed down', async () => {
    const [one, two] = [
      await program.create('/topics', { name: 'One' }),
      await program.create('/topics', { name: 'Two' }),
    ];
    await program.create('/concepts', { title: 'A', topicIds: [one] });
    const b = await program.create('/concepts', { title: 'B', topicIds: [one, two] });
    const c = await program.create('/concepts', { title: 'C', priority: 'high' });
    await program.create('/concepts', { title: 'Design', type: 'template' });
    await program.connect(b, c);

    expect(await titles('sort=title')).toEqual(['A', 'B', 'C']);
    expect(await titles('type=template')).toEqual(['Design']);
    expect(await titles(`topicIds=${one},${two}&sort=title`)).toEqual(['A', 'B']);
    expect(await titles('status=solid,learning')).toEqual([]);
    expect(await titles('priority=high')).toEqual(['C']);
  });

  it('says which filters there are', async () => {
    const unknown = await program.ask('GET', '/concepts?topic=x');
    expect(unknown.error?.message).toMatch(/query\.topic: there is no such field/);
    const wrong = await program.ask('GET', '/concepts?status=done');
    expect(wrong.error?.message).toMatch(/new.*editing.*learning.*solid/);
  });
});

it('changes only what is sent', async () => {
  const topic = await program.create('/topics', { name: 'Caching' });
  const id = await program.create('/concepts', {
    title: 'Redis',
    topicIds: [topic],
  });
  const before = await program.ask<ConceptAnswer>('GET', `/concepts/${id}?include=lines`);
  const after = await program.ask<ConceptAnswer>('PATCH', `/concepts/${id}`, { priority: 'high' });
  const { lines, ...content } = before as ConceptDetail;
  expect(lines).toEqual([]);
  expect(after).toEqual({
    ...content,
    priority: 'high',
    version: after.version,
    updatedAt: after.updatedAt,
  });
  expect(after.version).not.toBe(before.version);
});

it('refers only to what exists', async () => {
  const answer = await program.ask('POST', '/concepts', { title: 'X', topicIds: ['top_nope'] });
  expect(answer.error?.message).toMatch(/body\.topicIds.*top_nope/);
  expect(await titles('')).toEqual([]);
});
