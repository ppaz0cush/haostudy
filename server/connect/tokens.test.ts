import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toClientId } from '@/contract';
import { createApp } from '../app';
import { askServer, createAi, listAis, ORIGIN, sendForm, statusAtMcp } from '../testing/sign-in';
import { createClient, signedInClient, type Client } from '../testing/client';
import { resetDatabase } from '../testing/database';
import type { Tokens } from './tokens';

const BACK = 'https://ai.example/back';
const CLIENT = toClientId('AI', [BACK]);
const OTHER = toClientId('Other', [BACK]);
const ai = createAi(CLIENT, BACK);

let user: Client;
beforeEach(async () => {
  await resetDatabase();
  user = await signedInClient();
});
afterEach(() => vi.restoreAllMocks());

const errorOf = async (response: Response | Promise<Response>) => {
  const answer = await response;
  const { error, access_token } = await answer.json<{ error?: string; access_token?: string }>();
  return access_token ? null : [answer.status, error];
};
const DEAD = [400, 'invalid_grant'];
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT count(*) AS count FROM ${table}`).first<{ count: number }>())!
    .count;
/** As if so much time had passed for the AIs. */
const pass = (time: string) =>
  env.DB.batch(
    ['ai_tokens', 'sessions'].map((table) =>
      env.DB.prepare(
        `UPDATE ${table} SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', expires_at, ?1) WHERE kind <> 'browser'`,
      ).bind(time),
    ),
  );

describe('a code', () => {
  it('is worth nothing without the secret, for another AI, or with another way back', async () => {
    const code = await ai.askUser(user);
    const wrong: Record<string, string>[] = [
      { code_verifier: 'x'.repeat(43) },
      { client_id: OTHER },
      { redirect_uri: 'https://ai.example/other' },
      { grant_type: 'refresh_token', refresh_token: code },
    ];
    for (const more of wrong) expect(await errorOf(ai.exchange(code, more))).toEqual(DEAD);
    expect(await errorOf(ai.exchange(code, { resource: 'https://evil.example/mcp' }))).toEqual([
      400,
      'invalid_target',
    ]);
    // Whoever has seen it can also not destroy it that way.
    expect(await errorOf(ai.exchange(code))).toBeNull();
  });

  it('is valid for five minutes', async () => {
    const code = await ai.askUser(user);
    await pass('-4 minutes');
    expect(await errorOf(ai.exchange(code))).toBeNull();
    const late = await ai.askUser(user);
    await pass('-6 minutes');
    expect(await errorOf(ai.exchange(late))).toEqual(DEAD);
  });

  it('ends the connection when somebody uses it for a second time', async () => {
    const code = await ai.askUser(user);
    const { access_token, refresh_token } = await (await ai.exchange(code)).json<Tokens>();
    expect(await errorOf(ai.exchange(code))).toEqual(DEAD);
    expect(await statusAtMcp(access_token)).toBe(401);
    expect(await errorOf(ai.renew(refresh_token))).toEqual(DEAD);
    expect(await listAis(user)).toEqual([]);
  });

  it('never gives two of them access, also when they come at the same moment', async () => {
    const code = await ai.askUser(user);
    const answers = await Promise.all(Array.from({ length: 5 }, () => ai.exchange(code)));
    const given = await Promise.all(answers.map((answer) => answer.json<Partial<Tokens>>()));
    expect(given.filter(({ access_token }) => access_token)).toHaveLength(1);
    expect(await count('ai_tokens')).toBe(0);
    expect(await listAis(user)).toEqual([]);
  });
});

describe('access', () => {
  it('is only for the address for AIs, for an hour, and needs what is meant for it', async () => {
    const tokens = await ai.connect(user);
    const program = createClient({ key: tokens.access_token });
    expect((await program.ask('GET', '/topics')).error?.code).toBe('signed_out');
    expect(await statusAtMcp(tokens.refresh_token)).toBe(401);
    await pass('-59 minutes');
    expect(await statusAtMcp(tokens.access_token)).toBe(200);
    await pass('-2 minutes');
    expect(await statusAtMcp(tokens.access_token)).toBe(401);
  });

  it('can be shorter for development, but not on the website', async () => {
    for (const [ENVIRONMENT, lifetime] of [
      ['local', 60],
      ['production', 3600],
    ] as const) {
      const { refresh_token } = await ai.connect(user);
      const response = await createApp().fetch(
        new Request(`${ORIGIN}/oauth/token`, {
          method: 'POST',
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token,
            client_id: CLIENT,
          }),
        }),
        { ...env, ENVIRONMENT, ACCESS_TOKEN_SECONDS: '60' },
      );
      expect(await response.json()).toMatchObject({ expires_in: lifetime });
    }
  });
});

describe('an AI renews its access', () => {
  it('with what it got last, and for a day also with the one before', async () => {
    const first = await ai.connect(user);
    const second = await (await ai.renew(first.refresh_token)).json<Tokens>();
    // Its answer was lost, or another process of the same program has only stored the first.
    await pass('-23 hours');
    const third = await (await ai.renew(first.refresh_token)).json<Tokens>();
    expect(await statusAtMcp(third.access_token)).toBe(200);
    await pass('-2 hours');
    expect(await errorOf(ai.renew(first.refresh_token))).toEqual(DEAD);
    expect(await errorOf(ai.renew(second.refresh_token))).toBeNull();
    expect(await errorOf(ai.renew(third.refresh_token))).toBeNull();
    expect(await listAis(user)).toHaveLength(1);
  });

  it('until it was not used for 90 days, and leaves nothing behind then', async () => {
    const { refresh_token } = await ai.connect(user);
    await pass('-89 days');
    const renewed = await (await ai.renew(refresh_token)).json<Tokens>();
    await pass('-89 days');
    expect(await listAis(user)).toHaveLength(1);
    await pass('-2 days');
    expect(await listAis(user)).toEqual([]);
    expect(await errorOf(ai.renew(renewed.refresh_token))).toEqual(DEAD);
    await ai.connect(user);
    expect(await count('ai_tokens')).toBe(3);
  });

  it('not for another AI, and not without end', async () => {
    let { refresh_token } = await ai.connect(user);
    expect(await errorOf(ai.renew(refresh_token, { client_id: OTHER }))).toEqual(DEAD);
    for (let time = 1; time < 100; time++) {
      ({ refresh_token } = await (await ai.renew(refresh_token)).json<Tokens>());
    }
    const refused = await ai.renew(refresh_token);
    expect(refused.headers.get('Retry-After')).toBe('600');
    // Nothing that would make an AI forget what it has.
    expect(await errorOf(refused)).toEqual([429, 'temporarily_unavailable']);
    await pass('-61 minutes');
    expect(await errorOf(ai.renew(refresh_token))).toBeNull();
  });
});

describe('disconnecting', () => {
  it('is possible for an AI with each thing that it has, but only for itself', async () => {
    for (const kind of ['access_token', 'refresh_token'] as const) {
      const tokens = await ai.connect(user);
      const token = tokens[kind];
      expect((await sendForm('/oauth/revoke', { token, client_id: OTHER })).status).toBe(400);
      expect(await statusAtMcp(tokens.access_token)).toBe(200);
      expect((await sendForm('/oauth/revoke', { token, client_id: CLIENT })).status).toBe(200);
      expect(await statusAtMcp(tokens.access_token)).toBe(401);
      expect((await sendForm('/oauth/revoke', { token })).status).toBe(200);
    }
    expect(await count('ai_tokens')).toBe(0);
  });
});

it('a stranger hears by the standard what is wrong, and writes nothing', async () => {
  const prepare = vi.spyOn(env.DB, 'prepare');
  const code = { grant_type: 'authorization_code', client_id: CLIENT, code: 'hsc_x' };
  const cases: [Record<string, string>, string][] = [
    [{}, 'invalid_request'],
    [{ grant_type: 'password', client_id: CLIENT }, 'unsupported_grant_type'],
    [{ grant_type: 'refresh_token', refresh_token: 'hsr_x' }, 'invalid_request'],
    [{ grant_type: 'refresh_token', refresh_token: 'hsr_x', client_id: 'x' }, 'invalid_client'],
    [{ grant_type: 'refresh_token', refresh_token: 'hsr_🧠', client_id: CLIENT }, 'invalid_grant'],
    [code, 'invalid_request'],
    [{ ...code, code_verifier: 'x' }, 'invalid_grant'],
    [{ ...code, code_verifier: 'x'.repeat(20_000) }, 'invalid_request'],
  ];
  for (const [form, error] of cases) {
    expect((await errorOf(sendForm('/oauth/token', form)))![1], JSON.stringify(form)).toBe(error);
  }
  const post = (init: RequestInit) =>
    errorOf(askServer(`${ORIGIN}/oauth/token`, { method: 'POST', ...init }));
  expect(
    await post({ body: JSON.stringify(code), headers: { 'Content-Type': 'application/json' } }),
  ).toEqual([400, 'invalid_request']);
  expect(await post({ body: new URLSearchParams('client_id=a&client_id=b&grant_type=x') })).toEqual(
    [400, 'invalid_request'],
  );
  expect(await errorOf(askServer(`${ORIGIN}/oauth/token`))).toEqual([404, 'invalid_request']);
  expect((await sendForm('/oauth/revoke', { token: 'hsr_x' })).status).toBe(200);
  expect(prepare).toHaveBeenCalled();
  for (const [statement] of prepare.mock.calls) expect(statement).toMatch(/^SELECT /);
});

it('keeps nothing secret in the database, and says nothing secret in the log', async () => {
  const log = (['log', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level));
  const code = await ai.askUser(user);
  const { access_token, refresh_token } = await (await ai.exchange(code)).json<Tokens>();
  await ai.exchange(code, { code_verifier: 'wrong' });
  const { results } = await env.DB.prepare(
    'SELECT * FROM ai_tokens t JOIN sessions s ON s.id = t.session_id',
  ).all();
  const written = JSON.stringify([results, log.map(({ mock }) => mock.calls)]);
  expect(results).toHaveLength(3);
  for (const secret of [code, access_token, refresh_token]) {
    expect(written).not.toContain(secret.slice(4));
  }
});
