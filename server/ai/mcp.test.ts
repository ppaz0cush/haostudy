import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changePermission, createSession } from '../auth/sessions';
import { connectAi } from '../testing/ai';
import { ApiError } from '../http/errors';
import { startProgram, type Program } from '../testing/program';
import { callTool } from './mcp';
import { TOOLS } from './tools';

const ADDRESS = 'http://localhost/mcp';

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

  it('carries out ten calls in one request and no more, as only older clients send them', async () => {
    const { token } = await createSession(env.DB, 'key', 'Reader', 'read');
    const calls = Array.from({ length: 12 }, (_, id) => ({
      jsonrpc: '2.0',
      id,
      method: 'tools/call',
      params: { name: 'get_settings', arguments: {} },
    }));
    const response = await post(calls, {
      Authorization: `Bearer ${token}`,
      'MCP-Protocol-Version': '2025-03-26',
    });
    const text = await response.text();
    expect(text.match(/"id":\d+/g)).toHaveLength(12);
    expect(text.match(/at most 10 calls/g)).toHaveLength(2);
  });

  it('answers a client of the standard, and names what each tool does', async () => {
    const { token } = await createSession(env.DB, 'key', 'Reader', 'read');
    const client = await connectAi(token);
    const { tools } = await client.listTools();
    expect(tools.find(({ name }) => name === 'search')?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    await program.create('/concepts', { title: 'Cache-aside' });
    const found = await client.callTool({ name: 'search', arguments: { query: 'cache' } });
    expect(found.structuredContent).toMatchObject({
      results: [
        {
          title: 'Cache-aside',
          url: expect.stringMatching(/^http:\/\/localhost\/main\/concepts\/cpt_/),
        },
      ],
    });
    const wrong = await client.callTool({ name: 'search', arguments: { word: 'cache' } });
    expect(wrong.isError).toBe(true);
    await client.close();
  });
});

it('sends neither too much, nor what has gone wrong inside', async () => {
  const { session } = await createSession(env.DB, 'key', 'Reader', 'read');
  const call = async (run: () => Promise<object>) => {
    const tool = { ...TOOLS[0]!, run };
    const { content, isError } = await callTool(
      tool,
      { env, session, origin: '', space: 'main' },
      {},
    );
    return { isError, text: (content[0] as { text: string }).text };
  };
  const long = await call(() => Promise.resolve({ text: 'Đọc 🚀'.repeat(10_000) }));
  expect(long.isError).toBe(true);
  expect(long.text).toMatch(/^The answer would have \d+ characters, .* Ask for less/);
  const broken = await call(() => Promise.reject(new Error('His own words')));
  expect(broken.isError).toBe(true);
  expect(broken.text).not.toContain('His own words');
});

it('writes down what has failed on the server, but not what the AI has asked for', async () => {
  const { session } = await createSession(env.DB, 'key', 'Reader', 'read');
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const fail = (error: Error) => {
    const tool = { ...TOOLS[0]!, run: () => Promise.reject(error) };
    return callTool(tool, { env, session, origin: '', space: 'main' }, {});
  };
  await fail(new ApiError('bad_request', 'id: is needed'));
  await fail(new ApiError('not_found', 'It is gone'));
  expect(log).not.toHaveBeenCalled();
  const { content } = await fail(new Error("D1_ERROR: You've exceeded the daily row read limit"));
  expect(content).toMatchObject([{ text: expect.stringContaining('today’s is used up') }]);
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.parse(String(log.mock.lastCall))).toMatchObject({
    event: 'tool_failed',
    tool: TOOLS[0]!.name,
    code: 'quota',
    stack: expect.any(String),
  });
  log.mockRestore();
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
