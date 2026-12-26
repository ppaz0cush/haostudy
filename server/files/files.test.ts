import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import type { Position, WireRecords } from '@/contract';
import { createClient, signedInClient, type Client } from '../testing/client';
import { startWorkspace } from '../testing/database';
import { MAX_TOTAL_BYTES } from '../limits';

let client: Client;
let id: string;
let known: Position;

beforeEach(async () => {
  ({ id, known } = await startWorkspace());
  client = await signedInClient();
});

const encode = (text: string) => new TextEncoder().encode(text).buffer;
const checksum = async (content: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', content))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
const upload = (sha256: string, content: ArrayBuffer) =>
  client.send('PUT', `/files/${sha256}`, content, {
    'Content-Length': String(content.byteLength),
  });

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><script>steal()</script></svg>';

async function attach(patch: Partial<WireRecords['attachments']> = {}) {
  const content = encode(SVG);
  const sha256 = await checksum(content);
  await upload(sha256, content);
  const value = {
    id: 'att_1',
    name: 'Sơ đồ "1".svg',
    mimeType: 'image/svg+xml',
    size: content.byteLength,
    sha256,
    createdAt: '2026-01-02T03:04:05.678Z',
    ...patch,
  };
  const answer = await client.ask('POST', `/workspaces/${id}/changes`, {
    since: known,
    batch: crypto.randomUUID(),
    changes: [{ table: 'attachments', id: 'att_1', value }],
  });
  return { answer, sha256 };
}

const ADDRESS = () => `/workspaces/${id}/attachments/att_1/content`;

it('files are only sent to somebody who is signed in, and cannot run scripts', async () => {
  await attach();
  const response = await client.send('GET', ADDRESS());
  expect(await response.text()).toBe(SVG);
  expect(Object.fromEntries(response.headers)).toMatchObject({
    'content-type': 'image/svg+xml',
    'content-security-policy': expect.stringMatching(/default-src 'none'.*sandbox/),
    'x-content-type-options': 'nosniff',
    'cache-control': 'private, max-age=31536000, immutable',
    'content-disposition': `inline; filename*=UTF-8''S%C6%A1%20%C4%91%E1%BB%93%20%221%22.svg`,
  });
  expect((await createClient().send('GET', ADDRESS())).status).toBe(401);
  const cached = await client.send('GET', ADDRESS(), undefined, {
    'If-None-Match': response.headers.get('ETag')!,
  });
  expect(cached.status).toBe(304);
});

it.each(['text/html', 'text/javascript', 'text/css', 'image/png,text/html'])(
  'a browser never takes a file for something that it could run: %s',
  async (mimeType) => {
    await attach({ mimeType });
    const { headers } = await client.send('GET', ADDRESS());
    expect(headers.get('Content-Type')).toBe('application/octet-stream');
    expect(headers.get('Content-Disposition')).toMatch(/^attachment/);
  },
);

const used = () =>
  env.DB.prepare('SELECT coalesce((SELECT bytes FROM files_total), 0) AS bytes').first<number>(
    'bytes',
  );
const reserved = () =>
  env.DB.prepare('SELECT coalesce(sum(size), 0) AS size FROM uploads').first<number>('size');

it('a file that did not arrive as it was sent is refused, and takes no space', async () => {
  const response = await upload(await checksum(encode('one thing')), encode('another'));
  expect(response.status).toBe(400);
  expect(await used()).toBe(0);
  expect(await reserved()).toBe(0);
});

it('equal files are stored once', async () => {
  const { sha256 } = await attach();
  expect((await upload(sha256, encode(SVG))).status).toBe(200);
  const { objects } = await env.FILES.list();
  expect(objects.map(({ key }) => key)).toEqual([`files/${sha256}`]);
});

it('an attachment needs its file', async () => {
  const { answer } = await attach({ sha256: 'b'.repeat(64) });
  expect(answer.error).toMatchObject({ code: 'inconsistent' });
});

it('a file that is too large is refused before it is read', async () => {
  const response = await client.send('PUT', `/files/${'a'.repeat(64)}`, encode('x'), {
    'Content-Length': String(51 * 1024 * 1024),
  });
  expect(response.status).toBe(413);
});

/** As if a large file was stored, so that there is only room for a few more bytes. */
const leave = async (bytes: number) =>
  env.DB.prepare("INSERT INTO files (sha256, size, stored_at) VALUES ('large', ?1, '')")
    .bind(MAX_TOTAL_BYTES - bytes - (await used())!)
    .run();

it('files stop where they would cost money, and what is stored already stays usable', async () => {
  const { sha256 } = await attach();
  await leave(5);
  const more = encode('One more file');
  const response = await upload(await checksum(more), more);
  expect(response.status).toBe(413);
  expect(await response.text()).toContain('no space for more files');
  expect((await env.FILES.list()).objects).toHaveLength(1);
  expect((await upload(sha256, encode(SVG))).status).toBe(200);
  expect((await client.send('GET', ADDRESS())).status).toBe(200);
});

it('files that arrive at the same time do not get past the limit together', async () => {
  await leave(25);
  const answers = await Promise.all(
    Array.from({ length: 6 }, async (_, index) => {
      const content = encode(`ten bytes${index}`);
      const sha256 = await checksum(content);
      const { status } = await upload(sha256, content);
      return { status, isStored: (await env.FILES.head(`files/${sha256}`)) !== null };
    }),
  );
  expect(answers.filter(({ status, isStored }) => status === 200 && isStored)).toHaveLength(2);
  expect(answers.filter(({ status, isStored }) => status === 413 && !isStored)).toHaveLength(4);
  expect(await used()).toBe(MAX_TOTAL_BYTES - 5);
  expect(await reserved()).toBe(0);
});

it('files are added up again when their total is missing, for example in a copy of the database', async () => {
  await attach();
  await leave(20);
  await env.DB.prepare('DELETE FROM files_total').run();
  const [large, small] = [encode('more than twenty bytes'), encode('ten bytes.')];
  expect((await upload(await checksum(large), large)).status).toBe(413);
  expect((await upload(await checksum(small), small)).status).toBe(200);
  expect(await used()).toBe(MAX_TOTAL_BYTES - 10);
});

it('an upload that never ended keeps its space until it is clear what became of it', async () => {
  const [arrived, lost, next] = [encode('arrived'), encode('lost'), encode('the next one')];
  await env.FILES.put(`files/${await checksum(arrived)}`, arrived);
  await leave(20);
  const begin = async (content: ArrayBuffer, at: Date) =>
    env.DB.prepare('INSERT INTO uploads (id, sha256, size, started_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(crypto.randomUUID(), await checksum(content), content.byteLength, at.toISOString())
      .run();
  await begin(arrived, new Date());
  await begin(lost, new Date());
  const store = async () => (await upload(await checksum(next), next)).status;
  expect(await store()).toBe(413);

  await env.DB.prepare("UPDATE uploads SET started_at = '2026-01-01T00:00:00.000Z'").run();
  expect(await store()).toBe(200);
  expect(await used()).toBe(MAX_TOTAL_BYTES - 1);
  expect(await reserved()).toBe(0);
  expect((await upload(await checksum(arrived), arrived)).status).toBe(200);
});

it('an old upload of the same content does not free the space of one that is running', async () => {
  const [content, next] = [encode('is coming'), encode('has no space')];
  const begin = async (startedAt: string) =>
    env.DB.prepare('INSERT INTO uploads (id, sha256, size, started_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(crypto.randomUUID(), await checksum(content), content.byteLength, startedAt)
      .run();
  await leave(20);
  await begin('2026-01-01T00:00:00.000Z');
  await begin(new Date().toISOString());
  expect((await upload(await checksum(next), next)).status).toBe(413);
  expect(await reserved()).toBe(content.byteLength);
});
