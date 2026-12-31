import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createPasswordParameters,
  currentSchemaVersion,
  deriveProof,
  type AccessEntry,
} from '@/contract';
import { createApp } from '../app';
import {
  createClient,
  createKey,
  newPassword,
  proofOf,
  signedInClient,
  type Client,
} from '../testing/client';
import { resetDatabase, startWorkspace } from '../testing/database';
import { describeBrowser } from './sessions';

beforeEach(resetDatabase);

const codeOf = async (answer: Promise<{ error?: { code: string } | undefined }>) =>
  (await answer).error?.code;

describe('the first password', () => {
  it('is chosen in the app on a local server, once', async () => {
    const client = createClient();
    expect(await client.status()).toEqual({
      isSignedIn: false,
      password: null,
      canSetUp: true,
      environment: 'local',
    });
    expect(await codeOf(client.signIn('anything'))).toBe('setup_required');
    const password = newPassword('first');
    await client.ask('POST', '/account/set-up', password);
    expect(await client.status()).toMatchObject({
      isSignedIn: true,
      password: { salt: password.salt, iterations: 600_000 },
      canSetUp: false,
    });
    expect(await codeOf(createClient().ask('POST', '/account/set-up', newPassword('other')))).toBe(
      'forbidden',
    );
  });

  it('cannot be chosen by whoever finds the address of a server in production', async () => {
    const request = new Request('https://haostudy.example/api/v1/account/set-up', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://haostudy.example' },
      body: JSON.stringify(newPassword('stranger')),
    });
    const response = await createApp().fetch(request, { ...env, ENVIRONMENT: 'production' });
    expect(response.status).toBe(403);
    const { results } = await env.DB.prepare('SELECT * FROM credentials').all();
    expect(results).toEqual([]);
  });

  it('needs enough rounds, whatever the client says', async () => {
    const weak = { ...newPassword('first'), iterations: 1000 };
    expect(await codeOf(createClient().ask('POST', '/account/set-up', weak))).toBe('bad_request');
  });
});

describe('signing in', () => {
  it('needs the right password, and gives a cookie that no script can read', async () => {
    await signedInClient();
    const client = createClient();
    expect(await codeOf(client.signIn('wrong'))).toBe('wrong_password');
    expect((await client.status()).isSignedIn).toBe(false);
    const response = await client.send('POST', '/account/sign-in', { proof: proofOf('first') });
    for (const cookie of response.headers.getSetCookie()) {
      expect(cookie).toMatch(/^haostudy_\w+=[\w-]+; .*Path=\/; HttpOnly; SameSite=Strict$/);
    }
    expect((await client.status()).isSignedIn).toBe(true);
  });

  it('is not possible with the cookie of a local server alone, which other servers there get as well', async () => {
    const client = await signedInClient({ origin: 'http://localhost:5180' });
    const { cookies, half } = client.memory();
    expect(half).toMatch(/^[\w-]{21}$/);
    const another = createClient({ origin: 'http://localhost:5180' });
    another.takeOver({ cookies });
    expect((await another.status()).isSignedIn).toBe(false);
    another.takeOver({ cookies: new Map(), half });
    expect((await another.status()).isSignedIn).toBe(false);
    another.takeOver({ cookies, half });
    expect((await another.status()).isSignedIn).toBe(true);
    // Two servers at the same time do not overwrite the cookie of each other.
    expect([...cookies.keys()]).toContain('haostudy_session_5180');
  });

  it('uses a cookie that only this address can set when the connection is encrypted', async () => {
    const client = await signedInClient({ origin: 'https://localhost' });
    const { cookies, half } = client.memory();
    expect(cookies.get('__Host-haostudy_session')).toMatch(/^[\w-]{43}$/);
    expect(half).toBeNull();
    const response = await client.send('POST', '/account/sign-in', { proof: proofOf('first') });
    for (const cookie of response.headers.getSetCookie()) {
      expect(cookie).toMatch(/^__Host-.*; Secure/);
    }
  });

  it('stores nothing with which somebody could sign in', async () => {
    const client = await signedInClient();
    const key = await createKey(client, 'Tool');
    const tables = await env.DB.batch(
      ['credentials', 'sessions', 'known_browsers'].map((table) =>
        env.DB.prepare(`SELECT * FROM ${table}`),
      ),
    );
    const stored = JSON.stringify(tables.map(({ results }) => results));
    const { cookies, half } = client.memory();
    expect(cookies.size).toBe(2);
    for (const secret of [proofOf('first'), ...cookies.values(), half!, key]) {
      expect(stored).not.toContain(secret);
    }
  });

  it('ends when nothing has happened for a month, and is prolonged by using it', async () => {
    const client = await signedInClient();
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const expiry = () =>
      env.DB.prepare('SELECT expires_at FROM sessions').first<string>('expires_at');
    await env.DB.prepare('UPDATE sessions SET last_used_at = ?1, expires_at = ?2')
      .bind(daysAgo(20), daysAgo(-10))
      .run();
    expect((await client.status()).isSignedIn).toBe(true);
    expect(Date.parse((await expiry())!)).toBeGreaterThan(Date.now() + 29 * 86_400_000);

    // But not for ever.
    await env.DB.prepare('UPDATE sessions SET created_at = ?1, last_used_at = ?2')
      .bind(daysAgo(175), daysAgo(3))
      .run();
    await client.status();
    expect(Date.parse((await expiry())!)).toBeLessThan(Date.now() + 6 * 86_400_000);

    await env.DB.prepare('UPDATE sessions SET expires_at = ?1').bind(daysAgo(1)).run();
    expect((await client.status()).isSignedIn).toBe(false);
  });
});

describe('access', () => {
  it('is private for every address, except for what is needed to sign in', async () => {
    const document = await createClient().ask<{
      paths: Record<string, Record<string, { security?: unknown[] }>>;
    }>('GET', '/openapi.json');
    const routes = Object.entries(document.paths).flatMap(([path, methods]) =>
      Object.entries(methods).map(([method, { security }]) => ({ method, path, security })),
    );
    expect(routes.length).toBeGreaterThan(15);
    const open: string[] = [];
    for (const { method, path, security } of routes) {
      const address = path
        .replaceAll(/\{sha256\}/g, 'a'.repeat(64))
        .replaceAll(/\{\w+\}/g, 'topics');
      const response = await createClient().send(method.toUpperCase(), address);
      if (response.status === 401) continue;
      open.push(`${method} ${path}`);
      expect(security, `${method} ${path} is documented as private`).toEqual([]);
    }
    expect(open.toSorted()).toEqual([
      'get /account',
      'get /health',
      // Asks for the password itself, every time.
      'post /account/connect',
      'post /account/set-up',
      'post /account/sign-in',
    ]);
  });

  it('is not given to pages of others that make the browser send the cookie', async () => {
    const client = await signedInClient({ origin: 'https://localhost' });
    const attack = createClient({ origin: 'https://localhost' });
    attack.takeOver(client.memory());
    for (const headers of [{ Origin: 'https://evil.example' }, { Origin: 'null' }]) {
      const response = await attack.send('POST', '/workspaces', {}, headers);
      expect(response.status).toBe(403);
    }
    expect((await attack.send('POST', '/workspaces', {})).status).toBe(200);
  });

  it('is not given to a neighbor either, for which the browser sends the cookie although it is strict', async () => {
    await startWorkspace();
    const client = await signedInClient({ origin: 'https://localhost' });
    const read = async (headers: Record<string, string>) =>
      (await client.send('GET', '/workspace', undefined, headers)).status;
    expect(await read({ 'Sec-Fetch-Site': 'same-site' })).toBe(403);
    expect(await read({ 'Sec-Fetch-Site': 'cross-site' })).toBe(403);
    // A WebSocket only says where it comes from.
    expect(await read({ Origin: 'https://render.localhost' })).toBe(403);

    expect(await read({ 'Sec-Fetch-Site': 'same-origin' })).toBe(200);
    // Somebody has typed the address, or opens a bookmark.
    expect(await read({ 'Sec-Fetch-Site': 'none' })).toBe(200);
    expect(await read({})).toBe(200);
  });

  it('is given to programs with a key, except for managing access', async () => {
    const client = await signedInClient();
    const key = await createKey(client, 'Copilot');
    expect(key).toMatch(/^hsk_[\w-]{43}$/);
    const program = createClient({ key, origin: 'http://localhost' });
    expect((await program.send('POST', '/workspaces', {}, { Origin: '' })).status).toBe(200);
    expect(await codeOf(program.ask('GET', '/account/access'))).toBe('forbidden');
    const more = { name: 'More', proof: proofOf('first') };
    expect(await codeOf(program.ask('POST', '/account/keys', more))).toBe('forbidden');

    const { entries } = await client.ask<{ entries: AccessEntry[] }>('GET', '/account/access');
    expect(entries).toMatchObject([
      { kind: 'key', name: 'Copilot', isCurrent: false },
      { kind: 'browser', name: 'Edge on Windows', isCurrent: true },
    ]);
    await client.ask('DELETE', `/account/access/${entries[0]!.id}`);
    expect(await codeOf(program.ask('GET', '/workspace'))).toBe('signed_out');
  });

  it('is listed with its last use, of which the first is noted at once', async () => {
    const client = await signedInClient();
    const key = await createKey(client, 'Copilot');
    const minutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    await env.DB.prepare(
      "UPDATE sessions SET created_at = ?1, last_used_at = ?1 WHERE kind = 'key'",
    )
      .bind(minutesAgo)
      .run();
    const lastUse = async () => {
      const { entries } = await client.ask<{ entries: AccessEntry[] }>('GET', '/account/access');
      return entries.find(({ kind }) => kind === 'key')!.lastUsedAt;
    };
    expect(await lastUse()).toBe(minutesAgo);
    await createClient({ key }).send('GET', '/workspace');
    expect(await lastUse()).not.toBe(minutesAgo);
  });

  it('ends for all other browsers when the password is changed', async () => {
    const client = await signedInClient();
    const other = createClient();
    await other.signIn('first');
    const change = (current: string) =>
      client.ask('POST', '/account/password', {
        current: proofOf(current),
        next: newPassword('second'),
      });
    expect(await codeOf(change('wrong'))).toBe('wrong_password');
    expect(await change('first')).toEqual({ done: true });
    expect((await client.status()).isSignedIn).toBe(true);
    expect((await other.status()).isSignedIn).toBe(false);
    expect(await codeOf(other.signIn('first'))).toBe('wrong_password');
    expect(await other.signIn('second')).toMatchObject({ done: true });
  });

  it('ends with signing out, also for a copy of the cookie', async () => {
    const client = await signedInClient();
    const memory = client.memory();
    const response = await client.send('POST', '/account/sign-out');
    // Otherwise the images would stay in the browser, for whoever uses it next.
    expect(response.headers.get('Clear-Site-Data')).toBe('"cache"');
    const copy = createClient();
    copy.takeOver(memory);
    expect((await copy.status()).isSignedIn).toBe(false);
  });

  it('needs the password again for a key, which has access for good', async () => {
    const client = await signedInClient();
    const create = (password: string) =>
      client.ask('POST', '/account/keys', { name: 'Stranger', proof: proofOf(password) });
    expect(await codeOf(create('wrong'))).toBe('wrong_password');
    expect(await codeOf(client.ask('POST', '/account/keys', { name: 'Stranger' }))).toBe(
      'bad_request',
    );
    const { entries } = await client.ask<{ entries: AccessEntry[] }>('GET', '/account/access');
    expect(entries.map(({ kind }) => kind)).toEqual(['browser']);
  });

  it('to all data at once is only for the user: a program can neither replace nor delete it', async () => {
    const { id: earlier } = await startWorkspace();
    const client = await signedInClient();
    const program = createClient({ key: await createKey(client, 'Copilot') });
    const { id: empty } = await program.ask<{ id: string }>('POST', '/workspaces', {});
    const activate = (who: Client) =>
      codeOf(who.ask('POST', `/workspaces/${empty}/activate`, { counts: {} }));
    const remove = (who: Client) => codeOf(who.ask('DELETE', `/workspaces/${earlier}`));
    expect(await activate(program)).toBe('forbidden');
    expect(await client.ask('GET', '/workspace')).toMatchObject({ id: earlier });
    expect(await activate(client)).toBeUndefined();
    expect(await remove(program)).toBe('forbidden');
    expect(await client.ask('GET', '/workspace')).toMatchObject({ kept: [{ id: earlier }] });
    expect(await remove(client)).toBeUndefined();
  });

  it('stays when its last use cannot be noted, for example at the daily limit', async () => {
    const client = await signedInClient();
    await env.DB.batch([
      env.DB.prepare("UPDATE sessions SET last_used_at = '2026-01-01T00:00:00.000Z'"),
      env.DB.prepare(
        "CREATE TRIGGER no_writes BEFORE UPDATE ON sessions BEGIN SELECT RAISE(ABORT, 'daily row writes'); END",
      ),
    ]);
    try {
      expect((await client.status()).isSignedIn).toBe(true);
    } finally {
      await env.DB.prepare('DROP TRIGGER no_writes').run();
    }
  });

  it('is refused to an app of another version of the data', async () => {
    await startWorkspace();
    const client = await signedInClient();
    const ask = (version: string) =>
      client.ask('GET', '/workspace', undefined, { 'X-HaoStudy-Data-Version': version });
    const version = currentSchemaVersion();
    expect(await codeOf(ask(String(version - 1)))).toBe('outdated_app');
    expect(await codeOf(ask(String(version)))).toBeUndefined();
  });
});

it('the proof depends on the password, the salt and the rounds, but not on how letters are typed', async () => {
  const parameters = { ...createPasswordParameters(), iterations: 1000 };
  const proof = await deriveProof('mật khẩu', parameters);
  expect(proof).toMatch(/^[\w-]{43}$/);
  expect(await deriveProof('mật khẩu'.normalize('NFD'), parameters)).toBe(proof);
  expect(await deriveProof('mat khau', parameters)).not.toBe(proof);
  expect(await deriveProof('mật khẩu', { ...parameters, iterations: 1001 })).not.toBe(proof);
  expect(await deriveProof('mật khẩu', createPasswordParameters())).not.toBe(proof);
});

it('browsers are described so that the user recognizes them', () => {
  expect(describeBrowser('Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0')).toBe('Firefox on Linux');
  expect(describeBrowser('curl/8.0')).toBe('Unknown browser');
  expect(describeBrowser(undefined)).toBe('Unknown browser');
});
