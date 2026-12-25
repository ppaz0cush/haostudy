import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ConceptAnswer } from '../concepts/schema';
import { resetDatabase } from '../testing/database';
import { startProgram, type Program } from '../testing/program';
import { createSession } from '../auth/sessions';
import { createClient } from '../testing/client';
import { describeCurrentWorkspace } from '../workspaces/workspaces';

let program: Program;
let id: string;
beforeEach(async () => {
  program = await startProgram('Copilot');
  id = await program.create('/concepts', { title: 'Redis' });
});

const read = () => program.ask<ConceptAnswer>('GET', `/concepts/${id}`);
const change = (content: unknown, headers?: Record<string, string>) =>
  program.ask<ConceptAnswer>('PATCH', `/concepts/${id}`, content, headers);
const logged = async () => {
  const { results } = await env.DB.prepare(
    `SELECT table_name, record_id, kind, before, actor FROM changes
     WHERE actor <> 'browser' ORDER BY revision`,
  ).all<Record<'table_name' | 'record_id' | 'kind' | 'before' | 'actor', string>>();
  return results;
};

it('changes that arrive at the same time are all made', async () => {
  const contents = [
    { title: 'Redis 8' },
    { description: 'Keeps data in memory' },
    { status: 'learning' },
    { priority: 'high' },
  ];
  const others = Array.from({ length: 6 }, (_, index) =>
    program.ask('POST', '/concepts', { title: `Concept ${index}` }),
  );
  const answers = await Promise.all([...contents.map((content) => change(content)), ...others]);
  expect(answers.map(({ error }) => error)).toEqual(answers.map(() => undefined));
  expect(await read()).toMatchObject(Object.assign({}, ...contents));
  expect(await program.ask('GET', '/concepts')).toMatchObject({ total: 7 });
});

it('the history has the record as it was, and names the key', async () => {
  await change({ title: 'Redis 8' });
  const log = await logged();
  expect(log).toMatchObject([
    { table_name: 'concepts', record_id: id, kind: 'create', actor: 'key: Copilot' },
    { table_name: 'concepts', record_id: id, kind: 'update', actor: 'key: Copilot' },
  ]);
  expect(JSON.parse(log[1]!.before)).toMatchObject({ title: 'Redis' });
});

it('an open app is told about the change', async () => {
  const { revision, head } = (await describeCurrentWorkspace(env.DB))!;
  await change({ title: 'Redis 8' });
  const delta = await program.ask<{ changes: unknown[] }>(
    'GET',
    `/workspaces/${program.workspaceId}/changes?revision=${revision}&head=${head}`,
  );
  expect(delta).toMatchObject({
    changes: [{ table: 'concepts', id, value: { title: 'Redis 8' } }],
  });
});

it('nothing is saved when nothing is different', async () => {
  const { version, updatedAt } = await read();
  expect(await change({ title: 'Redis', status: 'new', archived: false })).toMatchObject({
    version,
    updatedAt,
  });
  expect(await logged()).toHaveLength(1);
});

describe('with a version', () => {
  it('a change is refused when somebody else was faster', async () => {
    const response = await program.send('GET', `/concepts/${id}`);
    const seen = response.headers.get('ETag')!;
    const mine = await change({ title: 'Redis 8' }, { 'If-Match': seen });
    expect(mine.title).toBe('Redis 8');

    const late = await program.send(
      'PATCH',
      `/concepts/${id}`,
      { title: 'Valkey' },
      { 'If-Match': seen },
    );
    expect(late.status).toBe(412);
    expect(await late.json()).toMatchObject({
      error: { code: 'changed_meanwhile', details: { version: mine.version } },
    });
    expect((await read()).title).toBe('Redis 8');
  });

  it('deleting is refused in the same way', async () => {
    const { version } = await read();
    await change({ title: 'Redis 8' });
    const answer = await program.ask('DELETE', `/concepts/${id}`, undefined, {
      'If-Match': `"${version}"`,
    });
    expect(answer.error?.code).toBe('changed_meanwhile');
    expect((await read()).title).toBe('Redis 8');
  });

  it('the change of another record does not matter', async () => {
    const { version } = await read();
    await program.create('/concepts', { title: 'Kafka' });
    expect(await change({ status: 'solid' }, { 'If-Match': `"${version}"` })).toMatchObject({
      status: 'solid',
    });
  });
});

describe('with an Idempotency-Key', () => {
  const headers = { 'Idempotency-Key': 'a-key-for-kafka' };
  const add = (title: string, more = {}) =>
    program.ask<ConceptAnswer>('POST', '/concepts', { title }, { ...headers, ...more });

  it('a repeated request gets the first answer, and does nothing', async () => {
    const first = await add('Kafka');
    await program.ask('PATCH', `/concepts/${first.id}`, { title: 'Apache Kafka' });
    expect(await add('Kafka')).toEqual(first);
    expect(await program.ask('GET', '/concepts')).toMatchObject({ total: 2 });
  });

  it('two requests at once do it once', async () => {
    const [first, second] = await Promise.all([add('Kafka'), add('Kafka')]);
    expect(first).toEqual(second);
    expect(await program.ask('GET', '/concepts')).toMatchObject({ total: 2 });
  });

  it('it cannot be used for something else', async () => {
    await add('Kafka');
    expect((await add('Docker')).error?.code).toBe('bad_request');
    expect(await program.ask('GET', '/concepts')).toMatchObject({ total: 2 });
  });

  it('it belongs to one key', async () => {
    await add('Kafka');
    const { token } = await createSession(env.DB, 'key', 'Another program');
    const other = createClient({ key: token });
    const answer = await other.ask<ConceptAnswer>(
      'POST',
      '/concepts',
      { title: 'Docker' },
      headers,
    );
    expect(answer.title).toBe('Docker');
  });
});

it('says what to do while there is no data', async () => {
  await resetDatabase();
  const { token } = await createSession(env.DB, 'key', 'Copilot');
  const client = createClient({ key: token });
  expect(await client.ask('GET', '/overview')).toMatchObject({ topics: [], connectionKinds: [] });
  const answer = await client.ask('POST', '/concepts', { title: 'Redis' });
  expect(answer.error?.message).toMatch(/open the app in a browser first/);
});
