import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toClientId } from '@/contract';
import { createApp } from '../app';
import {
  approve,
  listAis,
  publishDescriptions,
  requestOf,
  statusAtMcp,
  createAi,
} from '../testing/sign-in';
import { createClient, proofOf, signedInClient, type Client } from '../testing/client';
import { resetDatabase } from '../testing/database';

const BACK = 'https://ai.example/back';
const CLIENT = toClientId('Trợ lý 🧠', [BACK]);
const DESCRIPTION = 'https://ai.example/client.json';

let user: Client;
let request: string;
beforeEach(async () => {
  await resetDatabase();
  user = await signedInClient();
  request = await requestOf({ client_id: CLIENT, redirect_uri: BACK });
});
afterEach(() => vi.restoreAllMocks());

const codeOf = async (...options: Parameters<typeof approve>) =>
  (await approve(...options)).error?.code;
const countRows = async () =>
  (await env.DB.prepare("SELECT count(*) AS count FROM sessions WHERE kind = 'ai'").first<{
    count: number;
  }>())!.count;

describe('only the user lets an AI in', () => {
  it('with his password, also in a browser that is not signed in', async () => {
    expect((await approve(createClient(), request)).wayBack).toMatch(
      /^https:\/\/ai\.example\/back/,
    );
    expect(await codeOf(user, request, { password: 'wrong' })).toBe('wrong_password');
    const [entry, ...others] = await listAis(user);
    expect(entry).toMatchObject({ name: 'Trợ lý 🧠', address: 'ai.example', permission: 'write' });
    expect(others).toEqual([]);
  });

  it('not from another website, and not when somebody has guessed too often', async () => {
    const body = { request, permission: 'read', proof: proofOf('first') };
    for (const Origin of ['https://evil.example', 'null']) {
      const response = await user.send('POST', '/account/connect', body, { Origin });
      expect(response.status).toBe(403);
    }
    const attacker = createClient({ address: '203.0.113.7' });
    for (let attempt = 0; attempt < 10; attempt++) {
      expect(await codeOf(attacker, request, { password: `${attempt}` })).toBe('wrong_password');
    }
    expect(await codeOf(attacker, request)).toBe('too_many_attempts');
    // It is the same count as for signing in.
    expect((await attacker.signIn('first')).error?.code).toBe('too_many_attempts');
    expect(await countRows()).toBe(0);
  });

  it('not before there is a password', async () => {
    await env.DB.prepare('DELETE FROM credentials').run();
    expect(await codeOf(createClient(), request)).toBe('setup_required');
  });

  it('and nobody with a request that the page would not show', async () => {
    const changed = await requestOf({ client_id: CLIENT, redirect_uri: 'https://evil.example/' });
    const { error } = await approve(user, changed);
    expect(error).toMatchObject({ code: 'bad_request', message: /redirect_uri/ });
    expect(await codeOf(user, '')).toBe('bad_request');
    expect(await codeOf(user, `${request}&${'x'.repeat(20_000)}`)).toBe('too_large');
    expect(await countRows()).toBe(0);
  });
});

it('forgets an AI that does not fetch its access', async () => {
  await approve(user, request);
  await env.DB.prepare("UPDATE sessions SET expires_at = '2026-01-01' WHERE kind = 'ai'").run();
  await env.DB.prepare("UPDATE ai_tokens SET expires_at = '2026-01-01'").run();
  expect(await listAis(user)).toEqual([]);
  await approve(user, request);
  expect(await countRows()).toBe(1);
  expect((await env.DB.prepare('SELECT kind FROM ai_tokens').all()).results).toHaveLength(1);
});

it('what the user decides later counts from the next request', async () => {
  const ai = createAi(CLIENT, BACK);
  const { access_token, refresh_token } = await ai.connect(user, 'write');
  const [entry] = await listAis(user);
  await user.ask('PATCH', `/account/access/${entry!.id}`, { permission: 'read' });
  expect(await (await ai.renew(refresh_token)).json()).toMatchObject({ scope: 'read' });
  await user.ask('DELETE', `/account/access/${entry!.id}`);
  expect(await statusAtMcp(access_token)).toBe(401);
});

describe('what the host of an AI says about it', () => {
  const describedRequest = (redirect_uri = BACK) =>
    requestOf({ client_id: DESCRIPTION, redirect_uri });
  const good = { client_id: DESCRIPTION, client_name: 'AI', redirect_uris: [BACK] };

  it('is only asked for after the password was right, and once', async () => {
    const fetched = publishDescriptions({ [DESCRIPTION]: good });
    await codeOf(user, await describedRequest(), { password: 'wrong' });
    expect(fetched).not.toHaveBeenCalled();
    await approve(user, await describedRequest());
    expect(fetched).toHaveBeenCalledExactlyOnceWith(
      DESCRIPTION,
      expect.objectContaining({ redirect: 'manual' }),
    );
    expect(new Headers(fetched.mock.lastCall![1]!.headers).has('Cookie')).toBe(false);
  });

  it('has to fit, or nothing is connected', async () => {
    const wrong: [unknown, RegExp][] = [
      [{ ...good, client_id: 'https://ai.example/other.json' }, /not valid/],
      [{ client_id: DESCRIPTION }, /not valid/],
      [{ ...good, redirect_uris: ['https://ai.example/other'] }, /changed the link/],
      [{ ...good, token_endpoint_auth_method: 'private_key_jwt' }, /prove who it is/],
      [
        {
          ...good,
          token_endpoint_auth_methods_supported: ['client_secret_basic'],
          token_endpoint_auth_method: 'client_secret_basic',
        },
        /prove who it is/,
      ],
      ['no object', /not valid/],
    ];
    for (const [description, reason] of wrong) {
      publishDescriptions({ [DESCRIPTION]: description });
      expect((await approve(user, await describedRequest())).error?.message).toMatch(reason);
    }
    expect(await countRows()).toBe(0);
  });

  it('is not needed when its host does not answer and the way back leads there', async () => {
    publishDescriptions({});
    expect((await approve(user, await describedRequest())).wayBack).toContain(BACK);
    expect(await listAis(user)).toMatchObject([{ name: 'ai.example', address: 'ai.example' }]);
    for (const foreign of [
      'https://evil.example/',
      'https://ai.example:8443/',
      'https://x.ai.example/',
    ]) {
      expect(await codeOf(user, await describedRequest(foreign))).toBe('unavailable');
    }
    expect(await countRows()).toBe(1);
    // A program from the same host has to look different in the list.
    await approve(user, await describedRequest('http://127.0.0.1:1234/callback'));
    expect(await listAis(user)).toContainEqual(
      expect.objectContaining({ name: 'ai.example/client.json', address: 'ai.example' }),
    );
  });

  it('is refused when something else arrives, although the way back leads there', async () => {
    const answers = [
      () => new Response('<html>Hello</html>'),
      () => new Response(JSON.stringify(good) + ' '.repeat(64 * 1024)),
      // Never ends, and would fill the memory without a limit.
      () =>
        new Response(
          new ReadableStream({ pull: (stream) => stream.enqueue(new Uint8Array(10_000)) }),
        ),
    ];
    for (const answer of answers) {
      vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async () => answer());
      expect((await approve(user, await describedRequest())).error).toMatchObject({
        code: 'refused',
        message: expect.stringContaining('not valid'),
      });
    }
    expect(await countRows()).toBe(0);
  });

  it('is taken from nowhere else, and not when it takes too long', async () => {
    const answer = vi.spyOn(globalThis, 'fetch');
    const foreign = await describedRequest('https://other.example/back');
    const refuse = async (response: (signal: AbortSignal) => Response | Promise<Response>) => {
      answer.mockImplementationOnce(async (_, init) => response(init!.signal!));
      expect((await approve(user, foreign)).error).toMatchObject({
        code: 'unavailable',
        message: expect.stringContaining('could not find out from ai.example'),
      });
    };
    const text = JSON.stringify({ ...good, redirect_uris: ['https://other.example/back'] });
    await refuse(() => Response.redirect('http://169.254.169.254/latest/meta-data', 302));
    await refuse(() => new Response(text, { status: 203 }));
    await refuse(() => Promise.reject(new TypeError('internal: 10.0.0.1 has refused')));
    const { timeout } = AbortSignal;
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((limit) => {
      expect(limit).toBe(5000);
      return timeout.call(AbortSignal, 50);
    });
    // Always a little, so that it never seems to have stopped.
    await refuse((signal) => {
      const drip = async (stream: ReadableStreamDefaultController) => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        signal.throwIfAborted();
        stream.enqueue(new Uint8Array(1));
      };
      return new Response(new ReadableStream({ pull: drip }));
    });
    expect(await countRows()).toBe(0);
  });

  it('gives an AI its name, without what could deceive the user', async () => {
    for (const [client_name, name] of [
      ['Trợ lý\u202E 🧠\n<b>', 'Trợ lý 🧠 <b>'],
      ['', 'ai.example'],
      [{ evil: true }, 'ai.example'],
    ]) {
      publishDescriptions({ [DESCRIPTION]: { ...good, client_name } });
      await approve(user, await describedRequest());
      expect((await listAis(user)).map((entry) => entry.name)).toContain(name);
      await env.DB.prepare("DELETE FROM sessions WHERE kind = 'ai'").run();
    }
  });
});

it('only the page for it can talk to the window of an AI that has opened it', async () => {
  const policyOf = async (path: string) => {
    const page = {
      fetch: async () =>
        new Response('<html>', { headers: { 'Cross-Origin-Opener-Policy': 'same-origin' } }),
    };
    const answer = await createApp().fetch(new Request(`http://localhost${path}`), {
      ...env,
      ASSETS: page as unknown as Fetcher,
    });
    return answer.headers.get('Cross-Origin-Opener-Policy');
  };
  expect(await policyOf('/connect?client_id=x')).toBe('unsafe-none');
  for (const path of ['/', '/connect/', '/connect/x', '/topics?x=/connect']) {
    expect(await policyOf(path)).toBe('same-origin');
  }
});
