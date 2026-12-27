import { describe, expect, it } from 'vitest';
import { readAiClient } from '@/contract';
import { ORIGIN, askServer, register } from '../testing/sign-in';

const refuse = async (metadata: unknown) => {
  const response = await register(metadata);
  return [response.status, (await response.json<{ error: string }>()).error];
};

describe('an AI registers itself', () => {
  it('and hears what is possible here, whatever else it has asked for', async () => {
    const response = await register({
      client_name: 'Trợ lý\u202E 🧠',
      redirect_uris: ['http://127.0.0.1:1234/', 'cursor://callback', 'https://ai.example/back'],
      token_endpoint_auth_method: 'client_secret_basic',
      grant_types: ['authorization_code'],
      application_type: 'web',
      logo_uri: 'javascript:alert(1)',
      jwks: { keys: [] },
    });
    expect(response.status).toBe(201);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const answer = await response.json<{ client_id: string }>();
    expect(answer).toEqual({
      client_id: expect.stringMatching(/^reg_[\w-]+$/),
      client_id_issued_at: expect.any(Number),
      client_name: 'Trợ lý 🧠',
      redirect_uris: ['http://127.0.0.1:1234/', 'https://ai.example/back'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
    expect(readAiClient(answer.client_id)).toMatchObject({ name: 'Trợ lý 🧠' });
  });

  it('with an id that still fits into an address, however much it says', async () => {
    const response = await register({
      client_name: '🧠'.repeat(1000),
      redirect_uris: Array.from(
        { length: 10 },
        (_, i) => `https://ai.example/${`${i}`.repeat(131)}`,
      ),
    });
    expect((await response.json<{ client_id: string }>()).client_id.length).toBeLessThan(2500);
  });

  it('but not with something that is unsafe or makes no sense', async () => {
    const good = ['https://ai.example/back'];
    for (const redirect_uris of [
      undefined,
      [],
      'https://ai.example/back',
      [1],
      ['http://ai.example/back'],
      ['cursor://callback'],
      Array.from({ length: 11 }, (_, i) => `https://ai.example/${i}`),
      [`https://ai.example/${'x'.repeat(1500)}`],
    ]) {
      expect(await refuse({ redirect_uris })).toEqual([400, 'invalid_redirect_uri']);
    }
    for (const metadata of [null, [], 'x', { redirect_uris: good, client_name: 5 }]) {
      expect((await refuse(metadata))[1]).toMatch(/^invalid_(client_metadata|redirect_uri)$/);
    }
    expect(await refuse({ redirect_uris: good, client_name: { toString: 'x' } })).toEqual([
      400,
      'invalid_client_metadata',
    ]);
    expect(await refuse({ redirect_uris: good, more: 'x'.repeat(20_000) })).toEqual([
      413,
      'invalid_request',
    ]);
    const noJson = await askServer(`${ORIGIN}/oauth/register`, { method: 'POST', body: '{' });
    expect(await noJson.json()).toMatchObject({ error: 'invalid_client_metadata' });
  });
});
