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

it('files that a browser would open as a page are offered for download', async () => {
  await attach({ mimeType: 'text/html', name: 'page.html' });
  const response = await client.send('GET', ADDRESS());
  expect(response.headers.get('Content-Disposition')).toMatch(/^attachment/);
});

it('a file that did not arrive as it was sent is refused', async () => {
  const response = await upload(await checksum(encode('one thing')), encode('another'));
  expect(response.status).toBe(400);
  expect(await env.DB.prepare('SELECT count(*) AS n FROM files').first('n')).toBe(0);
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

it('files stop where they would cost money, and what is stored already stays usable', async () => {
  const { sha256 } = await attach();
  await env.DB.prepare("INSERT INTO files (sha256, size, stored_at) VALUES ('large', ?1, '')")
    .bind(MAX_TOTAL_BYTES)
    .run();
  const more = encode('One more file');
  const response = await upload(await checksum(more), more);
  expect(response.status).toBe(413);
  expect(await response.text()).toContain('no space for more files');
  expect((await env.FILES.list()).objects).toHaveLength(1);
  expect((await upload(sha256, encode(SVG))).status).toBe(200);
  expect((await client.send('GET', ADDRESS())).status).toBe(200);
});
