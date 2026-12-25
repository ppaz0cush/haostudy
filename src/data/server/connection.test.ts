import { expect, it } from 'vitest';
import { createConnection } from './connection';

const answerTo = (status: number, body: string) =>
  createConnection({ fetch: async () => new Response(body, { status }) })
    .get('/workspace')
    .catch((error: unknown) => error);

it('an answer of Cloudflare itself is explained, whatever it looks like', async () => {
  const daily = { code: 'quota', message: expect.stringContaining('midnight UTC') as string };
  expect(await answerTo(429, 'error code: 1027')).toMatchObject(daily);
  expect(await answerTo(429, '<html>Too many requests</html>')).toMatchObject(daily);
  expect(await answerTo(503, '<h1>Error 1027</h1>')).toMatchObject(daily);
  expect(await answerTo(503, 'error code: 1102')).toMatchObject({ name: 'ServerFailureError' });
  expect(await answerTo(502, 'Ray ID: 8f1027ab31101c02')).toMatchObject({
    message: 'The server is not available at the moment (502)',
  });
});

it('too many attempts to sign in are no daily limit', async () => {
  const error = { code: 'too_many_attempts', message: 'Wait a minute' };
  expect(await answerTo(429, JSON.stringify({ error }))).toMatchObject(error);
});
