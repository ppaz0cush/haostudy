import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewRenderPage, RenderPage, RenderPageChange, RenderPages } from '@/contract';
import { createId } from '@/domain';
import { signedInClient, type Client } from '../testing/client';
import { resetDatabase } from '../testing/database';
import door from './door/index';
import { isPublicAddress, publicAddress } from './public';

/** With a script, an accent and an emoji. */
const HTML = '<!doctype html><title>Đồng bộ</title><script>document.title += " 🎯"; 1 < 2</script>';

let user: Client;
beforeEach(async () => {
  await resetDatabase();
  user = await signedInClient();
});

/** Stores HTML as the app does, and returns the checksum. */
async function store(html: string): Promise<string> {
  const bytes = new TextEncoder().encode(html);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha256 = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  const length = { 'Content-Length': String(bytes.byteLength) };
  const { status } = await user.send('PUT', `/files/${sha256}`, bytes.buffer, length);
  expect(status).toBe(200);
  return sha256;
}

const pageWith = async (page: Partial<NewRenderPage> & { html?: string } = {}) => {
  const { html = HTML, ...given } = page;
  const complete: NewRenderPage = {
    id: createId('pag'),
    title: 'Kafka',
    link: 'kafka',
    sha256: await store(html),
    ...given,
  };
  return complete;
};
const add = async (page?: Parameters<typeof pageWith>[0]) =>
  user.ask<RenderPage>('POST', '/render/pages', await pageWith(page));
const change = (id: string, changes: RenderPageChange) =>
  user.ask<RenderPage>('PATCH', `/render/pages/${id}`, changes);
const list = async () => (await user.ask<RenderPages>('GET', '/render/pages')).pages;

/** Somebody without a password, at the public address. */
const visit = (path: string, init?: RequestInit) =>
  exports.Pages.fetch(new Request(`https://render.example${path}`, init));
const seen = async (path: string) => {
  const response = await visit(path);
  return response.ok ? response.text() : response.status;
};

describe('the user', () => {
  it('adds pages, and has them in a list with the newest first', async () => {
    const createdAt = '2026-06-20T05:06:07.000Z';
    const old = await add({ title: ' Cũ 🎯 ', link: 'old', isArchived: true, createdAt });
    expect(old).toEqual({
      id: old.id,
      title: 'Cũ 🎯',
      link: 'old',
      sha256: await store(HTML),
      size: new TextEncoder().encode(HTML).byteLength,
      isArchived: true,
      createdAt,
      updatedAt: expect.stringMatching(/^20/),
    });
    const fresh = await add();
    expect(await list()).toEqual([fresh, old]);
  });

  it('gets one page when the same request comes twice, because its answer was lost', async () => {
    const page = await pageWith();
    const first = await user.ask('POST', '/render/pages', page);
    expect(await user.ask('POST', '/render/pages', page)).toEqual(first);
    expect(await list()).toHaveLength(1);
  });

  it('changes only what he names', async () => {
    const page = await add();
    await env.DB.prepare('UPDATE render_pages SET updated_at = created_at').run();
    expect(await change(page.id, { isArchived: true })).toMatchObject({ isArchived: true });
    const { updatedAt, ...changed } = await change(page.id, { title: 'ACK', link: 'kafka-ack' });
    const { updatedAt: before, ...rest } = page;
    expect(changed).toEqual({ ...rest, title: 'ACK', link: 'kafka-ack', isArchived: true });
    expect(updatedAt >= before).toBe(true);
    expect((await change(page.id, { isArchived: false })).isArchived).toBe(false);
  });

  it('is told when another page has the link, and nothing changes', async () => {
    const kafka = await add();
    const redis = await add({ link: 'redis' });
    expect((await add({ html: 'new' })).error?.code).toBe('link_taken');
    expect((await change(redis.id, { link: 'kafka', title: 'No' })).error?.code).toBe('link_taken');
    expect(await seen('/kafka')).toBe(HTML);
    expect((await list()).map(({ id }) => id).toSorted()).toEqual([kafka.id, redis.id].toSorted());
    expect((await list()).map(({ title }) => title)).toEqual(['Kafka', 'Kafka']);
  });

  it('cannot save a page without its HTML, or with a link that no address can have', async () => {
    const page = await add();
    const missing = 'a'.repeat(64);
    expect((await add({ link: 'new', sha256: missing })).error?.code).toBe('inconsistent');
    expect((await change(page.id, { sha256: missing })).error?.code).toBe('inconsistent');
    for (const link of ['', 'Kafka', '../up', 'a/b', 'đồng-bộ', 'k'.repeat(101)]) {
      expect((await change(page.id, { link })).error?.code, link).toBe('bad_request');
    }
    expect((await change(page.id, { title: ' ' })).error?.code).toBe('bad_request');
    expect(await list()).toEqual([page]);
  });

  it('deletes a page for good, also when another tab has done so already', async () => {
    const { id } = await add();
    for (let time = 0; time < 2; time++) {
      expect(await user.ask('DELETE', `/render/pages/${id}`)).toEqual({ done: true });
    }
    expect(await list()).toEqual([]);
    expect(await seen('/kafka')).toBe(404);
    expect((await change(id, { title: 'Back' })).error?.code).toBe('not_found');
    // The link is free again.
    expect((await add({ html: 'another' })).link).toBe('kafka');
  });

  it('gets the HTML as a file that no browser runs: at this address, a page could do whatever he can', async () => {
    const { sha256 } = await add();
    const file = await user.send('GET', `/backup/files/${sha256}`);
    expect(new TextDecoder().decode(await file.arrayBuffer())).toBe(HTML);
    expect(Object.fromEntries(file.headers)).toMatchObject({
      'content-type': 'application/octet-stream',
      'content-disposition': 'attachment',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    });
  });
});

describe('everybody', () => {
  it('opens a page without a password, exactly as it was stored', async () => {
    await add({ isArchived: true });
    const response = await visit('/kafka');
    expect(await response.text()).toBe(HTML);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-cache',
      'x-robots-tag': 'noindex, nofollow',
      'x-content-type-options': 'nosniff',
    });
    expect(response.headers.has('set-cookie')).toBe(false);
  });

  it('sees what is there now, without loading again what has not changed', async () => {
    const { id } = await add();
    const etag = (await visit('/kafka')).headers.get('ETag')!;
    const again = (sent: string) => visit('/kafka', { headers: { 'If-None-Match': sent } });
    expect((await again(etag)).status).toBe(304);
    // As it comes back when Cloudflare has compressed the page.
    expect((await again(`W/${etag}`)).status).toBe(304);
    await change(id, { sha256: await store('replaced') });
    expect(await (await again(etag)).text()).toBe('replaced');
    await change(id, { link: 'kafka-ack' });
    expect(await seen('/kafka')).toBe(404);
    expect(await seen('/kafka-ack')).toBe('replaced');
  });

  it('can follow links between pages that name their files', async () => {
    await add();
    expect(await seen('/Kafka.html')).toBe(HTML);
    expect(await seen('/kafka.htm?from=redis')).toBe(HTML);
  });

  it('finds nothing else of HaoStudy, and no list', async () => {
    await add();
    for (const path of [
      '/',
      '/index.html',
      '/redis',
      '/kafka/',
      '/kafka/more',
      '/api/v1/health',
      '/api/v1/account',
      '/api/v1/render/pages',
      '/draft/api/v1/workspace',
      '/wiki/api/v1/workspace',
      '/mcp',
      '/%00',
      '/kafka%20',
    ]) {
      const response = await visit(path);
      const text = await response.text();
      expect(response.status, path).toBe(404);
      expect(text, path).toContain('There is no page at this address.');
      expect(text, path).not.toMatch(/haostudy|kafka/i);
    }
    expect((await visit('/kafka', { method: 'POST' })).status).toBe(404);
    const head = await visit('/kafka', { method: 'HEAD' });
    expect([head.status, await head.text()]).toEqual([200, '']);
  });

  it('is told in plain words when it does not work, and only what could be a page asks the database', async () => {
    const { sendPublicPage } = await import('./public');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { prepare: () => expect.unreachable() } as unknown as D1Database;
    const ask = (path: string) =>
      sendPublicPage(new Request(`https://render.example${path}`), { ...env, DB: broken });
    expect((await ask('/not a link')).status).toBe(404);
    expect((await ask(`/${'k'.repeat(101)}`)).status).toBe(404);
    expect(log).not.toHaveBeenCalled();
    const answer = await ask('/kafka');
    expect(answer.status).toBe(503);
    expect(await answer.text()).toContain('cannot be shown at the moment');
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('the door', () => {
  it('passes on what HaoStudy says, and says so itself when that does not answer', async () => {
    const request = () =>
      new Request<unknown, IncomingRequestCfProperties>('https://render.example/kafka');
    const PAGES = { fetch: async () => new Response('a page') } as unknown as Fetcher;
    expect(await (await door.fetch(request(), { PAGES })).text()).toBe('a page');

    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const gone = {
      fetch: () => Promise.reject(new Error('has no such entrypoint')),
    } as unknown as Fetcher;
    const answer = await door.fetch(request(), { PAGES: gone });
    expect(answer.status).toBe(503);
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('the public address', () => {
  it('is a second name of a local server, which has only the pages', async () => {
    await add();
    const { address } = await user.ask<RenderPages>('GET', '/render/pages');
    expect(address).toBe('http://render.localhost');
    const at = (path: string) => exports.default.fetch(new Request(address + path));
    expect(await (await at('/kafka')).text()).toBe(HTML);
    expect((await at('/api/v1/health')).status).toBe(404);
    expect(publicAddress(env, 'http://127.0.0.1:5180/api/v1/render/pages')).toBe(
      'http://render.localhost:5180',
    );
  });

  it('is what the release says on the website, and there a name decides nothing', () => {
    const RENDER_ADDRESS = 'https://render.example.workers.dev';
    expect(publicAddress({ RENDER_ADDRESS }, 'https://haostudy.example.com/')).toBe(RENDER_ADDRESS);
    const url = 'http://render.localhost/kafka';
    expect(isPublicAddress(url, { ENVIRONMENT: 'local' })).toBe(true);
    expect(isPublicAddress(url, { ENVIRONMENT: 'production' })).toBe(false);
    expect(isPublicAddress('http://localhost/kafka', { ENVIRONMENT: 'local' })).toBe(false);
  });
});
