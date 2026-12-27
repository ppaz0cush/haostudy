import { beforeEach, expect, it } from 'vitest';
import type { RecordHistory } from '@/contract';
import { startProgram, type Program } from '../../testing/program';
import {
  board,
  concept,
  connection,
  kind,
  place,
  question,
  removal,
  review,
  topic,
} from '../../testing/records';
import type { EarlierValues } from './schema';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const history = (table: string, id: string) =>
  program.ask<RecordHistory>(
    'GET',
    `/workspaces/${program.workspaceId}/records/${table}/${id}/history`,
  );
/** The revision of the last change. */
const last = async (table: string, id: string) => (await history(table, id)).states[0]!.revision;
const restore = (id: string, values: Partial<EarlierValues>, headers?: Record<string, string>) =>
  program.ask('POST', `/history/${id}/restore`, values, headers);

it('one field gets back what it was, and all others stay', async () => {
  await program.store([
    concept('cpt_1', { title: 'Cũ 🎈', description: 'one', status: 'learning' }),
  ]);
  await program.ask('PATCH', '/concepts/cpt_1', { title: 'New', description: 'two' });
  const revision = await last('concepts', 'cpt_1');
  await program.ask('PATCH', '/concepts/cpt_1', { status: 'solid', description: 'three' });

  expect(await restore('cpt_1', { revision, fields: ['title'] })).toMatchObject({
    type: 'concept',
    id: 'cpt_1',
    missing: [],
  });
  expect(await program.ask('GET', '/concepts/cpt_1')).toMatchObject({
    title: 'Cũ 🎈',
    description: 'three',
    status: 'solid',
  });
  await restore('cpt_1', { revision, fields: ['description', 'status', 'status'] });
  expect(await program.ask('GET', '/concepts/cpt_1')).toMatchObject({
    description: 'one',
    status: 'learning',
  });
});

it('links come back as far as they still lead to something', async () => {
  await program.store([
    topic('top_a'),
    topic('top_b'),
    concept('cpt_1', { topicIds: ['top_a', 'top_b'] }),
  ]);
  await program.store([concept('cpt_1', { topicIds: [] })]);
  const revision = await last('concepts', 'cpt_1');
  await program.ask('DELETE', '/topics/top_b');
  expect(await restore('cpt_1', { revision, fields: ['topicIds'] })).toMatchObject({
    missing: ['top_b'],
  });
  expect(await program.ask('GET', '/concepts/cpt_1')).toMatchObject({ topics: [{ id: 'top_a' }] });

  await program.store([concept('cpt_1', { topicIds: [] })]);
  await program.ask('DELETE', '/topics/top_a');
  expect(await restore('cpt_1', { revision, fields: ['topicIds'] })).toMatchObject({
    error: { code: 'inconsistent', message: expect.stringContaining('"topicIds"') },
  });
});

it('a connection that was turned around comes back as a whole', async () => {
  await program.store([kind('rlt_uses'), concept('cpt_a'), concept('cpt_b')]);
  await program.store([connection('rel_1', 'cpt_a', 'cpt_b')]);
  await program.store([connection('rel_1', 'cpt_b', 'cpt_a')]);
  const revision = await last('relationships', 'rel_1');
  expect(await restore('rel_1', { revision, fields: ['sourceId'] })).toMatchObject({
    type: 'connection',
  });
  expect(await program.ask('GET', '/connections/rel_1')).toMatchObject({
    source: { id: 'cpt_a' },
    target: { id: 'cpt_b' },
  });

  await program.store([connection('rel_1', 'cpt_b', 'cpt_a')]);
  await program.store([connection('rel_2', 'cpt_a', 'cpt_b')]);
  expect(await restore('rel_1', { revision, fields: ['targetId'] })).toMatchObject({
    error: { code: 'inconsistent' },
  });
});

it('a place on a board gets its position back, and the board counts as changed', async () => {
  await program.store([concept('cpt_a'), board('brd_1'), place('nod_1', 'brd_1', 'cpt_a')]);
  const { updatedAt } = await program.ask('GET', '/boards/brd_1');
  const { value } = place('nod_1', 'brd_1', 'cpt_a');
  await program.store([{ table: 'boardNodes', id: 'nod_1', value: { ...value, x: 900 } as never }]);
  const revision = await last('boardNodes', 'nod_1');
  await restore('nod_1', { revision, fields: ['x'] });
  const after = await program.ask<{ nodes: object[]; updatedAt: string }>('GET', '/boards/brd_1');
  expect(after.nodes).toMatchObject([{ conceptId: 'cpt_a', x: 10 }]);
  expect(after.updatedAt).not.toBe(updatedAt);
});

it('what somebody wrote offline and was overruled has to be asked for', async () => {
  await program.store([concept('cpt_1', { title: 'one' })]);
  const mine = concept('cpt_1', { title: 'Viết trên tàu 🚆' });
  await program.store([concept('cpt_1', { title: 'two' })], [mine]);
  const revision = await last('concepts', 'cpt_1');
  expect(await restore('cpt_1', { revision, fields: ['title'] })).toMatchObject({
    error: { code: 'bad_request', message: expect.stringContaining('overruled') },
  });
  await restore('cpt_1', { revision, fields: ['title'], overruled: true });
  expect(await program.ask('GET', '/concepts/cpt_1')).toMatchObject({ title: 'Viết trên tàu 🚆' });
  await restore('cpt_1', { revision, fields: ['title'], overruled: false });
  expect(await program.ask('GET', '/concepts/cpt_1')).toMatchObject({ title: 'one' });
});

it('refuses what cannot be put back, and says why', async () => {
  await program.store([
    concept('cpt_1', { title: 'one' }),
    question('qst_1'),
    review('rev_1', 'qst_1'),
  ]);
  const { version } = await program.ask<{ version: string }>('GET', '/concepts/cpt_1');
  await program.store([concept('cpt_1', { title: 'two' })]);
  const revision = await last('concepts', 'cpt_1');
  const codeOf = async (...given: Parameters<typeof restore>) =>
    (await restore(...given)).error?.code;

  for (const field of ['id', 'updatedAt', 'documentId', 'nonsense', 'constructor'])
    expect(await codeOf('cpt_1', { revision, fields: [field] })).toBe('bad_request');
  expect(await codeOf('cpt_1', { revision, fields: [] })).toBe('bad_request');
  expect(await codeOf('cpt_1', { revision, fields: ['status'] })).toBe('bad_request');
  expect(await codeOf('cpt_1', { revision: 9_999, fields: ['title'] })).toBe('not_found');
  expect(await codeOf('nothing', { revision, fields: ['title'] })).toBe('not_found');
  const values = { revision, fields: ['title'] };
  expect(await codeOf('cpt_1', values, { 'If-Match': `"${version}"` })).toBe('changed_meanwhile');

  const { value } = review('rev_1', 'qst_1');
  await program.store([
    { table: 'questionReviews', id: 'rev_1', value: { ...value, confidence: 5 } as never },
  ]);
  const practice = await last('questionReviews', 'rev_1');
  expect(await codeOf('rev_1', { revision: practice, fields: ['confidence'] })).toBe('forbidden');

  await program.store([removal('concepts', 'cpt_1')]);
  expect(await codeOf('cpt_1', values)).toBe('inconsistent');
});
