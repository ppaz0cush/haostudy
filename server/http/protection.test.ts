import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { Env } from '../env';

const ask = (address: string, ENVIRONMENT: Env['ENVIRONMENT']) =>
  createApp().fetch(new Request(address), { ...env, ENVIRONMENT });

describe('the server answers', () => {
  it.each(['http://localhost:5180', 'http://127.0.0.1:5180', 'http://[::1]:5180'])(
    'on this computer: %s',
    async (origin) => {
      expect((await ask(`${origin}/api/v1/account`, 'local')).status).toBe(200);
      expect((await ask(`${origin}/api/v1/account`, 'production')).status).toBe(200);
    },
  );

  it('on the internet only in production, and only with encryption', async () => {
    const path = 'haostudy.example/api/v1/account';
    expect((await ask(`https://${path}`, 'production')).status).toBe(200);
    expect((await ask(`http://${path}`, 'production')).status).toBe(403);
    expect((await ask(`https://${path}`, 'local')).status).toBe(403);
    expect((await ask('http://192.168.1.20:5180/api/v1/account', 'local')).status).toBe(403);
  });
});

it('lets no browser keep, show or index an answer, also when there is nothing', async () => {
  for (const path of ['/api/v1/health', '/api/v1/nothing', '/assets/Earlier-12345678.js']) {
    const response = await ask(`http://localhost${path}`, 'local');
    expect(Object.fromEntries(response.headers), path).toMatchObject({
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex, nofollow',
      'x-request-id': expect.any(String),
    });
  }
});
