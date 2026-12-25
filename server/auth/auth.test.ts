import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createPasswordParameters, deriveProof, type AccessEntry } from '@/contract';
import { createApp } from '../app';
import { createClient, newPassword, proofOf, signedInClient } from '../testing/client';
import { resetDatabase, startWorkspace } from '../testing/database';
import { clientOf } from './attempts';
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
    const cookie = response.headers.get('Set-Cookie');
    expect(cookie).toMatch(/^haostudy_session=[\w-]{43}; .*Path=\/; HttpOnly; SameSite=Strict$/);
    expect((await client.status()).isSignedIn).toBe(true);
  });

  it('uses a cookie that only this address can set when the connection is encrypted', async () => {
    const client = await signedInClient({ origin: 'https://haostudy.example' });
    expect(client.cookie).toMatch(/^__Host-haostudy_session=/);
    const response = await client.send('POST', '/account/sign-in', { proof: proofOf('first') });
    expect(response.headers.get('Set-Cookie')).toContain('; Secure');
  });

  it('stores nothing with which somebody could sign in', async () => {
    const client = await signedInClient();
    const { key } = await client.ask<{ key: string }>('POST', '/account/keys', { name: 'Tool' });
    const tables = await env.DB.batch([
      env.DB.prepare('SELECT * FROM credentials'),
      env.DB.prepare('SELECT * FROM sessions'),
    ]);
    const stored = JSON.stringify(tables.map(({ results }) => results));
    for (const secret of [proofOf('first'), client.cookie.split('=')[1]!, key]) {
      expect(stored).not.toContain(secret);
    }
  });

  it('is refused after ten wrong passwords, also with the right one, but only from there', async () => {
    await signedInClient();
    const attacker = createClient({ address: '203.0.113.7' });
    for (let attempt = 0; attempt < 10; attempt++) {
      expect(await codeOf(attacker.signIn(`guess ${attempt}`))).toBe('wrong_password');
    }
    const response = await attacker.send('POST', '/account/sign-in', { proof: proofOf('first') });
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('900');
    // Refusing costs no writes, of which there is a limited number per day.
    const count = 'SELECT count(*) AS number FROM failed_sign_ins';
    expect(await env.DB.prepare(count).first('number')).toBe(10);

    const owner = createClient({ address: '198.51.100.1' });
    expect(await owner.signIn('first')).toEqual({ done: true });
    await env.DB.prepare('UPDATE failed_sign_ins SET at = ?1')
      .bind(new Date(Date.now() - 16 * 60_000).toISOString())
      .run();
    expect(await attacker.signIn('first')).toEqual({ done: true });
  });

  it('is refused for everybody when the wrong passwords come from many places', async () => {
    await signedInClient();
    await env.DB.batch(
      Array.from({ length: 100 }, (_, index) =>
        env.DB.prepare('INSERT INTO failed_sign_ins (client, at) VALUES (?1, ?2)').bind(
          `client ${index}`,
          new Date().toISOString(),
        ),
      ),
    );
    expect(await codeOf(createClient().signIn('first'))).toBe('too_many_attempts');
  });

  it('counts a whole IPv6 connection as one place', () => {
    const from = (address: string) => clientOf(new Headers({ 'CF-Connecting-IP': address }));
    expect(from('2001:db8:1:2:aaaa::1')).toBe(from('2001:db8:1:2:bbbb:1:2:3'));
    expect(from('2001:db8:1:2::1')).not.toBe(from('2001:db8:1:3::1'));
    expect(from('203.0.113.7')).toBe('203.0.113.7');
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
      'post /account/set-up',
      'post /account/sign-in',
    ]);
  });

  it('is not given to pages of others that make the browser send the cookie', async () => {
    const client = await signedInClient();
    const attack = createClient();
    attack.cookie = client.cookie;
    for (const headers of [{ Origin: 'https://evil.example' }, { Origin: 'null' }]) {
      const response = await attack.send('POST', '/workspaces', {}, headers);
      expect(response.status).toBe(403);
    }
    expect((await attack.send('POST', '/workspaces', {})).status).toBe(200);
  });

  it('is given to programs with a key, except for managing access', async () => {
    const client = await signedInClient();
    const { key } = await client.ask<{ key: string }>('POST', '/account/keys', { name: 'Copilot' });
    expect(key).toMatch(/^hsk_[\w-]{43}$/);
    const program = createClient({ key, origin: 'http://localhost' });
    expect((await program.send('POST', '/workspaces', {}, { Origin: '' })).status).toBe(200);
    expect(await codeOf(program.ask('GET', '/account/access'))).toBe('forbidden');
    expect(await codeOf(program.ask('POST', '/account/keys', { name: 'More' }))).toBe('forbidden');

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
    const { key } = await client.ask<{ key: string }>('POST', '/account/keys', { name: 'Copilot' });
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
    expect(await other.signIn('second')).toEqual({ done: true });
  });

  it('ends with signing out, also for a copy of the cookie', async () => {
    const client = await signedInClient();
    const { cookie } = client;
    await client.ask('POST', '/account/sign-out');
    const copy = createClient();
    copy.cookie = cookie;
    expect((await copy.status()).isSignedIn).toBe(false);
  });

  it('is refused to an app of another version of the data', async () => {
    const client = await signedInClient();
    await startWorkspace();
    const { cookie } = await signedInClient();
    client.cookie = cookie;
    const ask = (version: string) =>
      client.ask('GET', '/workspace', undefined, { 'X-HaoStudy-Data-Version': version });
    expect(await codeOf(ask('5'))).toBe('outdated_app');
    expect(await codeOf(ask('6'))).toBeUndefined();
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
