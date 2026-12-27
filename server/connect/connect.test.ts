import { env } from 'cloudflare:workers';
import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientProvider,
} from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  approve,
  askServer,
  createAi,
  listAis,
  ORIGIN,
  publishDescriptions,
  register,
  requestOf,
  sendForm,
  statusAtMcp,
} from '../testing/sign-in';
import { signedInClient, type Client as User } from '../testing/client';
import { startWorkspace } from '../testing/database';
import type { Tokens } from './tokens';

let user: User;
beforeEach(async () => {
  await startWorkspace();
  user = await signedInClient();
});
afterEach(() => vi.restoreAllMocks());

/** How the AIs behaved at the end of 2026. */
const DESCRIBED = {
  'https://chatgpt.com/oauth/client.json': {
    client_name: 'ChatGPT',
    redirect_uris: ['https://chatgpt.com/connector_platform_oauth_redirect'],
    token_endpoint_auth_method: 'private_key_jwt',
    token_endpoint_auth_methods_supported: ['none', 'private_key_jwt'],
    grant_types: ['authorization_code', 'refresh_token'],
  },
  'https://claude.ai/oauth/mcp-oauth-client-metadata': {
    client_name: 'Claude',
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    token_endpoint_auth_method: 'none',
  },
  'https://claude.ai/oauth/claude-code-client-metadata': {
    client_name: 'Claude Code',
    redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
    token_endpoint_auth_method: 'none',
  },
};
const publish = () =>
  publishDescriptions(
    Object.fromEntries(
      Object.entries(DESCRIBED).map(([id, rest]) => [id, { client_id: id, ...rest }]),
    ),
  );

const REGISTERED = {
  Claude: {
    redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: 'read write offline_access',
  },
  Grok: {
    redirect_uris: ['https://grok.com/connectors/callback'],
    token_endpoint_auth_method: 'client_secret_basic',
    grant_types: ['authorization_code'],
  },
  Gemini: {
    redirect_uris: ['https://vertexaisearch.cloud.google.com/oauth-redirect'],
    token_endpoint_auth_method: 'client_secret_post',
    contacts: ['nobody@example.com'],
  },
  'GitHub Copilot': {
    redirect_uris: ['http://127.0.0.1:33418/', 'http://localhost:33418/'],
    application_type: 'native',
    token_endpoint_auth_method: 'none',
  },
  Codex: { redirect_uris: ['http://127.0.0.1:5555/callback/$y$y$y'], logo_uri: null },
  'Visual Studio Code': {
    redirect_uris: ['https://vscode.dev/redirect', 'http://localhost/', 'vscode://callback'],
  },
};

describe('an AI is let in, reads, and stays connected', () => {
  const cases: [
    name: string,
    id: string | null,
    goesTo: string,
    address: string | null,
    resource?: string,
  ][] = [
    [
      'ChatGPT',
      'https://chatgpt.com/oauth/client.json',
      'https://chatgpt.com/connector_platform_oauth_redirect',
      'chatgpt.com',
      `${ORIGIN}/mcp`,
    ],
    [
      'Claude',
      'https://claude.ai/oauth/mcp-oauth-client-metadata',
      'https://claude.ai/api/mcp/auth_callback',
      'claude.ai',
      `${ORIGIN}/mcp`,
    ],
    [
      'Claude Code',
      'https://claude.ai/oauth/claude-code-client-metadata',
      'http://localhost:54545/callback',
      'claude.ai',
      ORIGIN,
    ],
    ['Claude', null, 'https://claude.ai/api/mcp/auth_callback', 'claude.ai', `${ORIGIN}/`],
    ['Grok', null, 'https://grok.com/connectors/callback', 'grok.com'],
    [
      'Gemini',
      null,
      'https://vertexaisearch.cloud.google.com/oauth-redirect',
      'vertexaisearch.cloud.google.com',
    ],
    ['GitHub Copilot', null, 'http://127.0.0.1:33418/', null, `${ORIGIN}/mcp/`],
    // It has registered once and comes back later, when the port is taken.
    ['GitHub Copilot', null, 'http://localhost:61234/', null],
    ['Codex', null, 'http://127.0.0.1:1455/callback/$y$y$y', null],
    ['Visual Studio Code', null, 'http://localhost:7777/', null],
  ];

  it.each(cases)('%s (%s) at %s', async (name, id, redirectUri, address, resource) => {
    publish();
    const clientId =
      id ??
      (
        await (
          await register({
            client_name: name,
            ...REGISTERED[name as keyof typeof REGISTERED],
          })
        ).json<{ client_id: string }>()
      ).client_id;
    const target: Record<string, string> = resource ? { resource } : {};

    const { wayBack } = await approve(
      user,
      await requestOf({
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'read write offline_access',
        ...target,
      }),
      { permission: 'read' },
    );
    expect(wayBack.startsWith(`${redirectUri}?code=hsc_`)).toBe(true);
    const { searchParams } = new URL(wayBack);
    expect(searchParams.get('state')).toBe('state of the AI');
    expect(searchParams.get('iss')).toBe(ORIGIN);

    const ai = createAi(clientId, redirectUri);
    const response = await ai.exchange(searchParams.get('code')!, target);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const tokens = await response.json<Tokens>();
    expect(tokens).toEqual({
      access_token: expect.stringMatching(/^hsa_[\w-]{43}$/),
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: expect.stringMatching(/^hsr_[\w-]{43}$/),
      scope: 'read',
    });
    expect(await statusAtMcp(tokens.access_token)).toBe(200);
    expect(await listAis(user)).toMatchObject([{ name, address, permission: 'read' }]);

    const renewed = await (await ai.renew(tokens.refresh_token, target)).json<Tokens>();
    expect(await statusAtMcp(renewed.access_token)).toBe(200);
    // The one from before is valid for as long as it was promised.
    expect(await statusAtMcp(tokens.access_token)).toBe(200);
    expect(await listAis(user)).toHaveLength(1);

    expect((await sendForm('/oauth/revoke', { token: renewed.refresh_token })).status).toBe(200);
    expect(await statusAtMcp(renewed.access_token)).toBe(401);
    expect(await (await ai.renew(renewed.refresh_token)).json()).toMatchObject({
      error: 'invalid_grant',
    });
    expect(await listAis(user)).toEqual([]);
  });
});

it('an AI hears where to sign in, but no scopes: one that may only read would ask the user every hour', async () => {
  const metadata = `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`;
  const challengeFor = async (headers: Record<string, string>) =>
    (await askServer(`${ORIGIN}/mcp`, { method: 'POST', headers })).headers.get('WWW-Authenticate');
  expect(await challengeFor({})).toBe(metadata);
  expect(await challengeFor({ Authorization: 'Bearer hsa_old' })).toBe(
    `${metadata}, error="invalid_token"`,
  );
});

/** What a program has to remember for the library of the protocol's authors. */
function rememberSignIn(clientMetadataUrl?: string) {
  const memory: Partial<{
    client: Awaited<ReturnType<OAuthClientProvider['clientInformation']>>;
    tokens: Awaited<ReturnType<OAuthClientProvider['tokens']>>;
    verifier: string;
    page: URL;
  }> = {};
  const provider: OAuthClientProvider = {
    redirectUrl: 'http://127.0.0.1:4567/callback',
    ...(clientMetadataUrl && { clientMetadataUrl }),
    clientMetadata: {
      client_name: 'Trợ lý 🧠',
      redirect_uris: ['http://127.0.0.1:4567/callback'],
      grant_types: ['authorization_code', 'refresh_token'],
    },
    state: () => 'from the library',
    clientInformation: () => memory.client,
    saveClientInformation: (client) => void (memory.client = client),
    tokens: () => memory.tokens,
    saveTokens: (tokens) => void (memory.tokens = tokens),
    codeVerifier: () => memory.verifier!,
    saveCodeVerifier: (verifier) => void (memory.verifier = verifier),
    redirectToAuthorization: (page) => void (memory.page = page),
    invalidateCredentials: (scope) => {
      if (scope !== 'verifier') delete memory.tokens;
      if (scope === 'all' || scope === 'client') delete memory.client;
    },
  };
  return { memory, provider };
}

describe('the client library of the protocol signs in', () => {
  const ID = 'https://ai.example/client.json';

  it.each([
    ['by registering itself', undefined, 'Trợ lý 🧠', null],
    ['with a description on its host', ID, 'Trợ lý ở xa', 'ai.example'],
  ])('%s', async (_, clientMetadataUrl, name, address) => {
    publishDescriptions({
      [ID]: {
        client_id: ID,
        client_name: 'Trợ lý ở xa',
        redirect_uris: ['http://127.0.0.1/callback'],
        token_endpoint_auth_method: 'none',
      },
    });
    const { memory, provider } = rememberSignIn(clientMetadataUrl);
    const start = () => {
      const transport = new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
        authProvider: provider,
        fetch: askServer,
      });
      const client = new Client({ name: 'test', version: '1' });
      return { transport, client, connected: client.connect(transport) };
    };
    const search = async () => {
      const { client, connected } = start();
      await connected;
      const found = await client.callTool({ name: 'search', arguments: { query: 'bộ nhớ' } });
      await client.close();
      return JSON.stringify(found.structuredContent);
    };
    await user.ask('POST', '/topics', { name: 'Bộ nhớ đệm 🧠' });

    const { transport, connected } = start();
    await expect(connected).rejects.toThrow(UnauthorizedError);
    expect(memory.page!.href).toMatch(/^http:\/\/localhost\/connect\?/);
    const { wayBack } = await approve(user, memory.page!.search);
    expect(new URL(wayBack).searchParams.get('state')).toBe('from the library');
    await transport.finishAuth(new URL(wayBack).searchParams);
    expect(await search()).toContain('Bộ nhớ đệm 🧠');
    expect(await listAis(user)).toMatchObject([{ name, address, permission: 'write' }]);

    // Its access is over, so it renews it without asking anybody.
    const before = memory.tokens!.access_token;
    delete memory.page;
    await env.DB.prepare("DELETE FROM ai_tokens WHERE kind = 'access'").run();
    expect(await search()).toContain('Bộ nhớ đệm 🧠');
    expect(memory.tokens!.access_token).not.toBe(before);
    expect(memory.page).toBeUndefined();

    // And after the user has disconnected it, it has to ask him again.
    const [entry] = await listAis(user);
    await user.ask('DELETE', `/account/access/${entry!.id}`);
    await expect(start().connected).rejects.toThrow(UnauthorizedError);
    expect(memory.page).toBeDefined();
    expect(memory.tokens).toBeUndefined();
  });
});
