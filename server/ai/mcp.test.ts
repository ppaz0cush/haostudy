import { env, exports } from 'cloudflare:workers';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { changePermission, createSession } from '../auth/sessions';
import { startProgram, type Program } from '../testing/program';

const ADDRESS = 'http://localhost/mcp';

/** A real client, as AIs use it. */
async function connect(token: string) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(ADDRESS), {
      fetch: (input, init) => exports.default.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  return client;
}

const post = (body: unknown, headers: Record<string, string> = {}) =>
  exports.default.fetch(
    new Request(ADDRESS, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

describe('the address for AIs', () => {
  it('sends whoever is not signed in to the sign-in', async () => {
    const strangers: Record<string, string>[] = [
      {},
      { Authorization: 'Bearer hsa_wrong' },
      { Cookie: 'haostudy_session=x' },
    ];
    for (const headers of strangers) {
      const response = await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers);
      expect(response.status).toBe(401);
      expect(response.headers.get('WWW-Authenticate')).toContain(
        'resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"',
      );
    }
  });

  it('answers a client of the standard, and names what each tool does', async () => {
    const { token } = await createSession(env.DB, 'key', 'Reader', 'read');
    const client = await connect(token);
    const { tools } = await client.listTools();
    expect(tools.find(({ name }) => name === 'search')?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    await program.create('/concepts', { title: 'Cache-aside' });
    const found = await client.callTool({ name: 'search', arguments: { query: 'cache' } });
    expect(found.structuredContent).toMatchObject({
      results: [
        { title: 'Cache-aside', url: expect.stringMatching(/^http:\/\/localhost\/concepts\/cpt_/) },
      ],
    });
    const wrong = await client.callTool({ name: 'search', arguments: { word: 'cache' } });
    expect(wrong.isError).toBe(true);
    await client.close();
  });
});

it('a key that may only read is refused by the API as soon as it wants to change something', async () => {
  const { token, session } = await createSession(env.DB, 'key', 'Reader', 'read');
  const ask = (method: string, path: string, body?: object) =>
    exports.default.fetch(
      new Request(`http://localhost/api/v1${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : null,
      }),
    );
  expect((await ask('GET', '/topics')).status).toBe(200);
  expect((await ask('POST', '/topics', { name: 'Java' })).status).toBe(403);
  await changePermission(env.DB, session.id, 'write');
  expect((await ask('POST', '/topics', { name: 'Java' })).status).toBe(200);
  await changePermission(env.DB, session.id, 'read');
  expect((await ask('POST', '/topics', { name: 'Kafka' })).status).toBe(403);
});
