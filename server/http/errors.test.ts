import { env } from 'cloudflare:workers';
import { beforeAll, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { createClient } from '../testing/client';
import { startProgram, type Program } from '../testing/program';

let program: Program;
beforeAll(async () => {
  program = await startProgram();
});

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
const JSON_TYPE = { 'Content-Type': 'application/json' };

it.each<[string, () => Promise<{ error?: { code: string; message: string } }>, string, RegExp]>([
  [
    'no key',
    () => createClient().ask('GET', '/overview'),
    'signed_out',
    /Authorization: Bearer hsk_….*Settings, Account/,
  ],
  [
    'a body whose type was forgotten',
    () => program.ask('POST', '/concepts', bytes('{"title":"Cache"}')),
    'bad_request',
    /Content-Type: application\/json/,
  ],
  [
    'broken JSON',
    () => program.ask('POST', '/concepts', bytes('{"title":"Cache",}'), JSON_TYPE),
    'bad_request',
    /^body: .*JSON/,
  ],
  [
    'several mistakes',
    () => program.ask('POST', '/concepts', { name: 'Cache', status: 'done' }),
    'bad_request',
    /body\.title.*body\.status: .*"learning".*body\.name: there is no such field/,
  ],
  [
    'an address that does not exist',
    () => program.ask('GET', '/concept/cpt_1'),
    'not_found',
    /openapi\.json/,
  ],
])('explains what is wrong with %s', async (_, act, code, message) => {
  const { error } = await act();
  expect(error).toMatchObject({ code, message: expect.stringMatching(message) });
});

it.each([
  ['nobody expected', 'x is not a function', 'internal'],
  ['the database reports', 'UNIQUE constraint failed: concepts.id', 'inconsistent'],
])('writes down when and where an error happened that %s', async (_, message, code) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const failing = () => {
    throw new Error(message);
  };
  const broken = { ...env, DB: { prepare: failing } as unknown as D1Database };
  const response = await createApp().request('/api/v1/health', {}, broken);
  const { error } = await response.json<{ error: { requestId: string } }>();
  expect(error).toMatchObject({ code });
  expect(log).toHaveBeenCalledOnce();
  expect(JSON.parse(String(log.mock.lastCall))).toEqual({
    at: expect.stringMatching(/^20\d\d-.*Z$/),
    requestId: error.requestId,
    method: 'GET',
    path: '/api/v1/health',
    code,
    message,
    stack: expect.stringContaining('failing'),
  });
  log.mockRestore();
});
