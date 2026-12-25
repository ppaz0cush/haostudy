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
  const uses = await program.create('/connection-kinds', { name: 'uses', inverseName: 'used by' });
  await program.create('/connections', { sourceId: aside, targetId: redis, kindId: uses });
  const board = await program.create('/boards', { name: 'Reading', nodes: [{ conceptId: aside }] });
  await program.create('/questions', { title: 'When is it stale?', conceptIds: [aside] });
  await program.ask('PATCH', `/topics/${caching}`, { fundamentalConceptIds: [aside] });

  expect(await program.ask<ConceptDetail>('GET', `/concepts/${aside}`)).toMatchObject({
    title: 'Cache-aside',
    topics: [{ id: caching, name: 'Caching', isFundamental: true }],
    document: { markdown: 'Read from the cache **first**.\n', isComplete: true },
    connections: [{ reads: 'Cache-aside uses Redis', target: { id: redis, title: 'Redis' } }],
    boards: [{ id: board, name: 'Reading' }],
    questions: [{ title: 'When is it stale?' }],
  });
  const other = await program.ask<ConceptDetail>('GET', `/concepts/${redis}`);
  expect(other).toMatchObject({
    document: null,
    connections: [{ reads: 'Cache-aside uses Redis' }],
    boards: [],
    questions: [],
  });
  const only = await program.ask<ConceptDetail>('GET', `/concepts/${aside}?include=boards`);
  expect(only.boards).toHaveLength(1);
  expect(only.document).toBeUndefined();
});

it('is marked wherever something refers to it when it is archived', async () => {
  const old = await program.create('/concepts', { title: 'Old' });
  const used = await program.create('/concepts', { title: 'Used' });
  const connection = await program.create('/connections', { sourceId: old, targetId: used });
  const board = await program.create('/boards', {
    name: 'Board',
    nodes: [{ conceptId: old }, { conceptId: used }],
  });
  const question = await program.create('/questions', { title: 'Why?', conceptIds: [old, used] });
  const { archivedAt } = await program.ask<ConceptAnswer>('PATCH', `/concepts/${old}`, {
    archived: true,
  });
  expect(archivedAt).toEqual(expect.any(String));

  const source = { id: old, title: 'Old', archivedAt };
  const target = { id: used, title: 'Used', archivedAt: null };
  const connections = [{ source, target }];
  expect(await program.ask('GET', `/concepts/${used}`)).toMatchObject({ connections });
  expect(await program.ask('GET', `/questions/${question}`)).toMatchObject({
    concepts: [source, target],
  });
  expect(await program.ask('GET', `/boards/${board}`)).toMatchObject({
    nodes: expect.arrayContaining([
      expect.objectContaining({ conceptId: old, title: 'Old', archivedAt }),
      expect.objectContaining({ conceptId: used, title: 'Used', archivedAt: null }),
    ]),
    connections,
  });
  // What a change answers is made in another way.
  const label = 'was replaced by';
  expect(await program.ask('PATCH', `/connections/${connection}`, { label })).toMatchObject({
    reads: 'Old was replaced by Used',
    source,
    target,
  });
  const moved = { nodes: [{ conceptId: old, x: 500 }] };
  expect(await program.ask('PATCH', `/boards/${board}/nodes`, moved)).toMatchObject({
    nodes: [{ conceptId: old, title: 'Old', archivedAt, x: 500 }],
  });
});

it('is deleted with its connections and its places on boards, but not with its questions', async () => {
  const doomed = await program.create('/concepts', {
    title: 'Doomed',
    document: { markdown: 'Words that stay' },
  });
  const other = await program.create('/concepts', { title: 'Other' });
  const connection = await program.create('/connections', { sourceId: doomed, targetId: other });
  const board = await program.create('/boards', {
    name: 'Board',
    nodes: [{ conceptId: doomed }, { conceptId: other }],
  });
  await program.ask('PATCH', `/boards/${board}`, { hiddenConnectionIds: [connection] });
  const question = await program.create('/questions', { title: 'Why?', conceptIds: [doomed] });
  const topic = await program.create('/topics', { name: 'T', fundamentalConceptIds: [doomed] });

  const deletion = await program.ask<Deletion>('DELETE', `/concepts/${doomed}`);
  expect(deletion.deleted).toEqual(
    expect.arrayContaining([
      { type: 'concept', id: doomed },
      { type: 'connection', id: connection },
    ]),
  );
  expect(deletion.changed).toEqual(expect.arrayContaining([{ type: 'question', id: question }]));

  expect(await program.ask('GET', `/boards/${board}`)).toMatchObject({
    nodes: [{ conceptId: other }],
    hiddenConnectionIds: [],
  });
  expect(await program.ask('GET', `/questions/${question}`)).toMatchObject({
    title: 'Why?',
    conceptIds: [],
  });
  expect(await program.ask('GET', `/topics/${topic}`)).toMatchObject({ fundamentalConceptIds: [] });
  expect(await program.ask('GET', `/documents/doc_${doomed}?format=text`)).toMatchObject({
    owner: null,
    text: 'Words that stay',
  });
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
    const text = { document: { markdown: 'Text' } };
    await program.create('/concepts', { title: 'A', topicIds: [one], status: 'solid' });
    const b = await program.create('/concepts', { title: 'B', topicIds: [one, two], ...text });
    const c = await program.create('/concepts', { title: 'C', priority: 'high' });
    const old = await program.create('/concepts', { title: 'Old', topicIds: [two] });
    await program.ask('PATCH', `/concepts/${old}`, { archived: true });
    await program.create('/connections', { sourceId: b, targetId: c });

    expect(await titles('sort=title')).toEqual(['A', 'B', 'C']);
    expect(await titles('sort=title&archived=any')).toEqual(['A', 'B', 'C', 'Old']);
    expect(await titles('archived=yes')).toEqual(['Old']);
    expect(await titles(`topicIds=${one},${two}&sort=title`)).toEqual(['A', 'B']);
    expect(await titles(`topicIds=${two}&document=with`)).toEqual(['B']);
    expect(await titles('status=solid,learning')).toEqual(['A']);
    expect(await titles('priority=high')).toEqual(['C']);
    expect(await titles('isolated=true')).toEqual(['A']);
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
    description: 'A store',
    topicIds: [topic],
    references: [{ title: 'Site', url: 'https://redis.io' }],
  });
  const before = await program.ask<ConceptAnswer>('GET', `/concepts/${id}?include=boards`);
  const after = await program.ask<ConceptAnswer>('PATCH', `/concepts/${id}`, { status: 'solid' });
  const { boards, ...content } = before as ConceptDetail;
  expect(boards).toEqual([]);
  expect(after).toEqual({
    ...content,
    status: 'solid',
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
