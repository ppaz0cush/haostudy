import { beforeEach, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import type { FileAnswer } from './schema';

const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2]).buffer;

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const upload = (headers: Record<string, string> = {}, query = 'name=flow.png') =>
  program.ask<FileAnswer>('POST', `/files?${query}`, PNG, {
    'Content-Type': 'image/png',
    'Content-Length': String(PNG.byteLength),
    ...headers,
  });

it('a file can be uploaded, shown in a text and read again', async () => {
  const file = await upload();
  expect(file).toMatchObject({ name: 'flow.png', mimeType: 'image/png', size: PNG.byteLength });

  const concept = await program.create('/concepts', {
    title: 'Cache-aside',
    document: { markdown: `![The flow](attachment:${file.id})` },
  });
  expect(await program.ask('GET', `/documents/${concept}`)).toMatchObject({
    markdown: `![The flow](attachment:${file.id})\n`,
  });

  expect(await program.ask('GET', '/files')).toMatchObject({ items: [file], total: 1 });
  expect(await program.ask('GET', `/files/${file.id}`)).toEqual(file);
  const content = await program.send('GET', `/files/${file.id}/content`);
  expect(content.headers.get('Content-Type')).toBe('image/png');
  expect(await content.arrayBuffer()).toEqual(PNG);
});

it('repeating an upload whose answer got lost makes no second file', async () => {
  const headers = { 'Idempotency-Key': 'upload-of-the-flow' };
  const file = await upload(headers);
  expect(await upload(headers)).toEqual(file);
  expect(await program.ask('GET', '/files')).toMatchObject({ total: 1 });
});

it('refuses content that is not what it says', async () => {
  const wrong = await upload({}, `name=flow.png&sha256=${'0'.repeat(64)}`);
  expect(wrong.error?.message).toMatch(/did not arrive as it was sent/);
  // This is what curl sends when nobody says what it is.
  const unknown = await upload({ 'Content-Type': 'application/x-www-form-urlencoded' });
  expect(unknown.error?.message).toMatch(/Content-Type/);
  expect(await program.ask('GET', '/files')).toMatchObject({ total: 0 });
});
