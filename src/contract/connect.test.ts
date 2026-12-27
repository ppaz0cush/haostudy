import { describe, expect, it } from 'vitest';
import { cleanName, isSafeRedirect, readAiClient, toClientId } from './ai-client';
import { addressOf, readConnectRequest, wayBack, type ConnectRequest } from './connect';

const ORIGIN = 'https://haostudy.example';
const CHATGPT = 'https://chatgpt.com/oauth/client.json';

/** What a well-behaved AI asks for, with what is different in a test. */
const ask = (changes: Record<string, string | undefined> = {}, more = '') => {
  const parameters = new URLSearchParams();
  const all = {
    response_type: 'code',
    client_id: CHATGPT,
    redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect',
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    code_challenge_method: 'S256',
    state: 'xyz',
    ...changes,
  };
  for (const [name, value] of Object.entries(all))
    if (value !== undefined) parameters.set(name, value);
  return readConnectRequest(`?${parameters}${more}`, ORIGIN);
};
const read = (...options: Parameters<typeof ask>) => ask(...options) as ConnectRequest;
const problemOf = (...options: Parameters<typeof ask>) =>
  (ask(...options) as { problem?: string }).problem;

describe('what an AI asks for', () => {
  it('is understood with each way to name this HaoStudy, and with what else AIs send', () => {
    for (const path of [undefined, '', ORIGIN, `${ORIGIN}/`, `${ORIGIN}/mcp`, `${ORIGIN}/mcp/`]) {
      expect(
        ask({ resource: path, scope: 'read write offline_access', prompt: 'consent' }),
      ).toEqual({
        client: { kind: 'described', id: CHATGPT, host: 'chatgpt.com' },
        redirectUri: 'https://chatgpt.com/connector_platform_oauth_redirect',
        challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
        state: 'xyz',
      });
    }
  });

  it('is explained when something is missing, wrong or not safe', () => {
    const wrong: [Parameters<typeof ask>, RegExp][] = [
      [[{ client_id: undefined }], /client_id/],
      [[{ client_id: 'chatgpt' }], /client_id/],
      [[{ redirect_uri: undefined }], /redirect_uri/],
      [[{ redirect_uri: 'http://chatgpt.com/' }], /redirect_uri/],
      [[{ response_type: 'token' }], /response_type/],
      [[{ response_mode: 'fragment' }], /response_type/],
      [[{ code_challenge: undefined }], /S256/],
      [[{ code_challenge: 'short' }], /S256/],
      [[{ code_challenge_method: 'plain' }], /S256/],
      [[{ code_challenge_method: undefined }], /S256/],
      [[{ resource: 'https://haostudy.example.evil.example/mcp' }], /resource/],
      [[{ resource: `${ORIGIN}/mcp` }, '&resource=https://evil.example/mcp'], /resource/],
      [[{}, '&redirect_uri=https://evil.example/'], /twice/],
      [[{ state: 'x'.repeat(9000) }], /too much/],
    ];
    for (const [options, reason] of wrong) expect(problemOf(...options)).toMatch(reason);
  });

  it('goes back only to an address that a registered AI has named, but to any port of this computer', () => {
    const client_id = toClientId('CLI', [
      'http://127.0.0.1:1234/callback?a=1',
      'http://localhost/$y$y',
      'https://ai.example:8443/back',
    ]);
    const isPossible = (redirect_uri: string) =>
      problemOf({ client_id, redirect_uri }) === undefined;
    for (const address of [
      'http://127.0.0.1:1234/callback?a=1',
      'http://127.0.0.1:50999/callback?a=1',
      'http://localhost:41234/$y$y',
      'https://ai.example:8443/back',
    ]) {
      expect(isPossible(address), address).toBe(true);
    }
    for (const address of [
      'http://127.0.0.1:1234/callback',
      'http://127.0.0.1:1234/callback?a=1&b=2',
      'http://localhost:1234/callback?a=1',
      'https://ai.example/back',
      'https://ai.example:8443/back/',
      'https://ai.example:8443/back?to=https://evil.example',
      'https://evil.example/back',
    ]) {
      expect(isPossible(address), address).toBe(false);
    }
  });
});

it('shows where an AI is, as far as somebody else vouches for it', () => {
  const registered = (address: string) =>
    addressOf(read({ client_id: toClientId('ChatGPT', [address]), redirect_uri: address }));
  expect(addressOf(read())).toBe('chatgpt.com');
  // Its description is from there, although it runs on this computer.
  expect(addressOf(read({ redirect_uri: 'http://localhost:1/callback' }))).toBe('chatgpt.com');
  expect(registered('https://evil.example:444/chatgpt.com')).toBe('evil.example:444');
  expect(registered('http://[::1]:33418/')).toBeNull();
});

it('goes back with everything that the AI needs, and leaves its address as it was', () => {
  const state = 'Đà Nẵng 🧠&code=other';
  const back = wayBack(read({ redirect_uri: 'https://ai.example/back?a=%7e%20b', state }), ORIGIN, {
    code: 'hsc_1',
  });
  expect(back).toMatch(/^https:\/\/ai\.example\/back\?a=%7e%20b&code=hsc_1&/);
  const { searchParams } = new URL(back);
  expect(searchParams.getAll('code')).toEqual(['hsc_1']);
  expect(searchParams.get('state')).toBe(state);
  expect(searchParams.get('iss')).toBe(ORIGIN);
  expect(wayBack(read({ state: undefined }), ORIGIN, { error: 'access_denied' })).toBe(
    'https://chatgpt.com/connector_platform_oauth_redirect?error=access_denied&iss=https%3A%2F%2Fhaostudy.example',
  );
});

it('refuses addresses that lead somewhere else than they seem to, or that others could listen to', () => {
  for (const address of [
    'https://chatgpt.com@evil.example/',
    'https://ai.example/#code',
    'https://ai.example\\@evil.example/',
    'https:ai.example/back',
    'https://ai.example/\n',
    'https://ai.example/\u202E',
    'http://localhost.evil.example/',
    'http://192.168.1.1/',
    'javascript:alert(1)//https://ai.example',
    'data:text/html,x',
    'cursor://callback',
    '//ai.example/',
    '',
  ]) {
    expect(isSafeRedirect(address), address).toBe(false);
  }
});

describe('who asks', () => {
  it('is never read from an address that is not public, or that can be written in two ways', () => {
    for (const id of [
      'http://ai.example/client.json',
      'https://ai.example',
      'https://ai.example/',
      'https://ai.example:8443/client.json',
      'https://ai.example:443/client.json',
      'https://me@ai.example/client.json',
      'https://ai.example/client.json#x',
      'https://ai.example/a/../client.json',
      'https://AI.example/client.json',
      'https://ai.example./client.json',
      'https://localhost/client.json',
      'https://router/client.json',
      'https://127.0.0.1/client.json',
      'https://2130706433/client.json',
      'https://0x7f.1/client.json',
      'https://[::1]/client.json',
      'https://[::ffff:169.254.169.254]/client.json',
      'https://printer.local/client.json',
      'https://metadata.google.internal/client.json',
      'https://nas.home.arpa/client.json',
      ' https://ai.example/client.json',
      'reg_',
      'reg_e30',
      `reg_${btoa('["a", 1]')}`,
    ]) {
      expect(readAiClient(id), id).toBeNull();
    }
  });

  it('stays readable, whatever the name of an AI contains', () => {
    expect(cleanName('  Trợ\u0323 lý\n\t“AI” 🧠 <b>code</b>  ')).toBe(
      'Trợ\u0323 lý “AI” 🧠 <b>code</b>',
    );
    expect(cleanName('\u202Emoc.tpgtahc\u202C \u0000\u200B\uD800Chat')).toBe('moc.tpgtahc Chat');
    const whole = '🖼️ ❤️‍🔥 👨‍👩‍👧 👋🏽 🇻🇳 1️⃣';
    expect(cleanName(`\u200D${whole}\uFE0F`)).toBe(whole);
    expect(Array.from(cleanName('🧠'.repeat(5000))!)).toHaveLength(60);
    for (const nothing of [null, undefined, '', '  \u200B\u3164 '])
      expect(cleanName(nothing)).toBeNull();
    // An id that somebody has written himself is no way around that.
    const id = `reg_${btoa(JSON.stringify(['a\u0007b', 'https://ai.example/']))}`;
    expect(readAiClient(id)).toMatchObject({ name: 'ab' });
    expect(readAiClient(toClientId('Trợ lý 🧠', ['https://ai.example/']))).toMatchObject({
      name: 'Trợ lý 🧠',
      redirectUris: ['https://ai.example/'],
    });
  });
});
