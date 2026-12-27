import { env, exports } from 'cloudflare:workers';
import { Client as McpClient, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { vi } from 'vitest';
import type { AccessEntry, ErrorBody, Permission } from '@/contract';
import { hashSecret } from '../auth/password';
import { createSession } from '../auth/sessions';
import type { Tokens } from '../connect/tokens';
import { proofOf, type Client } from './client';

export const ORIGIN = 'http://localhost';
const VERIFIER = 'a-secret-that-only-the-ai-knows-0123456789abcdef';

type Fetch = typeof fetch;
/** Asks the server like something that is not a browser. */
export const askServer: Fetch = (input, init) => exports.default.fetch(new Request(input, init));

export const sendForm = (path: string, form: Record<string, string>) =>
  askServer(ORIGIN + path, { method: 'POST', body: new URLSearchParams(form) });

export const register = (metadata: unknown) =>
  askServer(`${ORIGIN}/oauth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(metadata),
  });

/** What other hosts say about their AIs. Everything else is not there. */
export function publishDescriptions(descriptions: Record<string, unknown>) {
  const spy = vi.spyOn(globalThis, 'fetch');
  spy.mockImplementation(async (input) => {
    const description = descriptions[String(input)];
    return description === undefined
      ? new Response('Not here', { status: 404 })
      : Response.json(description);
  });
  return spy;
}

/** The address with which an AI opens the page, from "?" on. */
export const requestOf = async (more: Record<string, string>): Promise<string> => {
  const parameters = new URLSearchParams({
    response_type: 'code',
    code_challenge: await hashSecret(VERIFIER),
    code_challenge_method: 'S256',
    state: 'state of the AI',
    ...more,
  });
  return `?${parameters.toString()}`;
};

/** The user lets an AI in, on the page. */
export const approve = (
  user: Client,
  request: string,
  { permission = 'write', password = 'first' }: { permission?: Permission; password?: string } = {},
) =>
  user.ask<{ wayBack: string } & Partial<ErrorBody>>('POST', '/account/connect', {
    request,
    permission,
    proof: proofOf(password),
  });

/** An AI that does everything right, step by step, so that a test can do one of them in another way. */
export function createAi(clientId: string, redirectUri: string) {
  const form = { client_id: clientId, redirect_uri: redirectUri, code_verifier: VERIFIER };
  const exchange = (code: string, more: Record<string, string> = {}) =>
    sendForm('/oauth/token', { grant_type: 'authorization_code', code, ...form, ...more });
  const renew = (refresh_token: string, more: Record<string, string> = {}) =>
    sendForm('/oauth/token', {
      grant_type: 'refresh_token',
      refresh_token,
      client_id: clientId,
      ...more,
    });
  /** The code that the AI gets when the user has let it in. */
  const askUser = async (user: Client, permission?: Permission): Promise<string> => {
    const request = await requestOf({ client_id: clientId, redirect_uri: redirectUri });
    const { wayBack, error } = await approve(user, request, { ...(permission && { permission }) });
    if (error) throw new Error(error.message);
    return new URL(wayBack).searchParams.get('code')!;
  };
  return {
    exchange,
    renew,
    askUser,
    connect: async (user: Client, permission?: Permission): Promise<Tokens> =>
      (await exchange(await askUser(user, permission))).json(),
  };
}

/** What the address for AIs answers to somebody with this token. */
export const statusAtMcp = async (token: string): Promise<number> =>
  (
    await askServer(`${ORIGIN}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
  ).status;

/** What the settings show about the AIs that are connected. */
export const listAis = async (user: Client): Promise<AccessEntry[]> =>
  (await user.ask<{ entries: AccessEntry[] }>('GET', '/account/access')).entries.filter(
    ({ kind }) => kind === 'ai',
  );

/** An AI with the official client. It gets an answer as an object, or the words of an error. */
export async function startAi(permission: Permission = 'write', name = 'Claude') {
  const { token, session } = await createSession(env.DB, 'key', name, permission);
  const client = new McpClient({ name: 'test', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: (input, init) => exports.default.fetch(new Request(input, init)),
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  );
  const use = async <T extends object>(
    tool: string,
    input: object,
  ): Promise<T & { job: string; error?: string; repeated?: string }> => {
    const { content, isError } = await client.callTool({
      name: tool,
      arguments: { job: 'Test', ...input },
    });
    const [first] = content;
    const text = first?.type === 'text' ? first.text : '';
    return JSON.parse(isError ? JSON.stringify({ error: text }) : text);
  };
  /** In how many steps it has saved something so far. */
  const steps = () =>
    env.DB.prepare('SELECT count(DISTINCT revision) AS steps FROM changes WHERE actor = ?1')
      .bind(`key: ${name}`)
      .first<number>('steps');
  return { client, session, use, steps };
}
export type Ai = Awaited<ReturnType<typeof startAi>>;
