import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewRenderPage, RenderPage, RenderPageChange, RenderPages } from '@/contract';
import { createId } from '@/domain';
import { signedInClient, type Client } from '../testing/client';
import { resetDatabase } from '../testing/database';
import door from './door/index';
import { isPublicAddress, publicAddress } from '../public/address';
import { sendPublic } from '../public/send';
import { startProgram } from '../testing/program';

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
/** One that is private, as every new one. */
const addPrivate = async (page?: Parameters<typeof pageWith>[0]) =>
  user.ask<RenderPage>('POST', '/render/pages', await pageWith(page));
const add = async (page?: Parameters<typeof pageWith>[0]) => {
  const added = await addPrivate(page);
  return added.error ? added : change(added.id, { isPublic: true });
};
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
    const old = await addPrivate({ title: ' Cũ 🎯 ', link: 'old', isArchived: true, createdAt });
    expect(old).toEqual({
      id: old.id,
      title: 'Cũ 🎯',
      link: 'old',
      sha256: await store(HTML),
      size: new TextEncoder().encode(HTML).byteLength,
      isArchived: true,
      isPublic: false,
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

describe('whether a page is public', () => {
  it('is decided by the user alone: a new one is private, and everything else leaves that as it is', async () => {
    const page = await addPrivate();
    expect(page.isPublic).toBe(false);
    expect(await seen('/kafka')).toBe(404);
    for (let time = 0; time < 2; time++) {
      expect(await change(page.id, { isPublic: true })).toMatchObject({ isPublic: true });
    }
    expect(await seen('/kafka')).toBe(HTML);
    for (const changes of [
      { isArchived: true },
      { title: 'ACK' },
      { link: 'ack' },
      { sha256: await store('new') },
      { isArchived: false },
    ]) {
      expect((await change(page.id, changes)).isPublic, JSON.stringify(changes)).toBe(true);
    }
    expect(await seen('/ack')).toBe('new');
    for (let time = 0; time < 2; time++) {
      expect(await change(page.id, { isPublic: false })).toMatchObject({ isPublic: false });
    }
    expect(await seen('/ack')).toBe(404);
    // In one step, it is the new link that is public, and not the one from before.
    await change(page.id, { link: 'kafka', isPublic: true });
    expect([await seen('/kafka'), await seen('/ack')]).toEqual(['new', 404]);
  });

  it('is not decided by a change that was refused', async () => {
    const { id } = await addPrivate();
    const refused = await change(id, { sha256: 'a'.repeat(64), isPublic: true });
    expect(refused.error?.code).toBe('inconsistent');
    expect(await seen('/kafka')).toBe(404);
  });

  it('ends with the page: another one that gets its link is private', async () => {
    const { id } = await add();
    await user.ask('DELETE', `/render/pages/${id}`);
    expect((await addPrivate({ html: 'another' })).isPublic).toBe(false);
    expect(await seen('/kafka')).toBe(404);
  });
});

describe('a private page', () => {
  const OPENED = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
  const open = (path: string, headers: Record<string, string> = {}) =>
    visit(path, { headers: { ...OPENED, ...headers }, redirect: 'manual' });
  const findUrl = async (link = 'kafka') => {
    const { url } = await user.ask<{ url: string }>('POST', '/render/open', { link });
    const { origin, pathname, search } = new URL(url);
    expect(origin).toBe('http://render.localhost');
    return pathname + search;
  };
  /** What the browser has after that: the header that it sends along. */
  const passFor = async (link = 'kafka') => {
    const answer = await open(await findUrl(link));
    return { Cookie: answer.headers.get('Set-Cookie')!.split(';')[0]! };
  };
  const age = (days: number) =>
    env.DB.prepare(
      `UPDATE render_passes SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', expires_at, ?1)`,
    )
      .bind(`-${days} days`)
      .run();

  it('opens for the user from the app, and again after that, and the ticket is gone from the address', async () => {
    await addPrivate();
    const url = await findUrl();
    const ticket = new URL(url, 'https://x').searchParams.get('haostudy-ticket')!;
    expect(ticket).toMatch(/^[\w-]{43}$/);
    const answer = await open(`${url}&from=notes`);
    expect(answer.status).toBe(303);
    expect(answer.headers.get('Location')).toBe('/kafka?from=notes');
    const cookie = answer.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(
      /^__Secure-page=[\w-]{43}; Path=\/kafka; Max-Age=31536000; HttpOnly; SameSite=Lax; Secure$/,
    );
    expect(cookie).not.toContain(ticket);

    const pass = { Cookie: cookie.split(';')[0]! };
    for (let time = 0; time < 2; time++) {
      const page = await open('/kafka?from=notes', pass);
      expect(withoutScript(await page.text())).toBe(HTML);
      expect(Object.fromEntries(page.headers)).toMatchObject({
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex, nofollow',
      });
      // It is a stranger for all other pages, and for HaoStudy.
      const policy = page.headers.get('Content-Security-Policy')!;
      expect(policy).toMatch(/^sandbox .*allow-scripts/);
      expect(policy).not.toContain('allow-same-origin');
      expect(page.headers.has('ETag')).toBe(false);
      expect(page.headers.has('Set-Cookie')).toBe(false);
    }
    // Nothing in the database opens it.
    const { results } = await env.DB.prepare('SELECT * FROM render_passes').all();
    const stored = JSON.stringify(results);
    expect(stored).not.toContain(ticket);
    expect(stored).not.toContain(cookie.slice('__Secure-page='.length, 40));
  });

  it('takes a ticket once, for a minute, and only for its own page', async () => {
    await addPrivate();
    await addPrivate({ link: 'salary', html: 'secret' });
    const used = await findUrl();
    await open(used);
    const late = await findUrl();
    await age(1);
    const other = (await findUrl()).replace('/kafka', '/salary');
    for (const url of [used, late, other, '/kafka?haostudy-ticket=', '/none?haostudy-ticket=x']) {
      const answer = await open(url);
      // Also then, it does not stay in the address.
      expect(answer.status, url).toBe(303);
      expect(answer.headers.get('Location')).toBe(new URL(url, 'https://x').pathname);
      expect(answer.headers.has('Set-Cookie'), url).toBe(false);
    }
  });

  it('opens with its own pass and with no other', async () => {
    await addPrivate();
    await addPrivate({ link: 'salary', html: 'secret' });
    const pass = await passFor('kafka');
    expect((await open('/kafka', pass)).status).toBe(200);
    expect((await open('/salary', pass)).status).toBe(404);
    expect((await open('/salary', { Cookie: `__Secure-page=x; ${pass.Cookie}` })).status).toBe(404);
  });

  it('is not there for a script or a frame of another page, although the browser sends the pass along', async () => {
    await addPrivate();
    const pass = await passFor();
    const ticket = await findUrl();
    for (const headers of [
      { 'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty' },
      { 'Sec-Fetch-Mode': 'same-origin', 'Sec-Fetch-Dest': 'empty' },
      { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'iframe' },
      { 'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script' },
      // A browser that is too old to say it.
      { 'Sec-Fetch-Mode': '', 'Sec-Fetch-Dest': '' },
    ]) {
      const answer = await open('/kafka', { ...pass, ...headers });
      expect(answer.status, JSON.stringify(headers)).toBe(404);
      const taken = await open(ticket, headers);
      expect([taken.status, taken.headers.has('Set-Cookie')]).toEqual([404, false]);
    }
    const head = await visit('/kafka', { method: 'HEAD', headers: { ...OPENED, ...pass } });
    expect(head.status).toBe(404);
    // Nobody has used it up.
    expect((await open(ticket)).headers.has('Set-Cookie')).toBe(true);
  });

  it('closes when he signs out, when it is deleted, and when it was not used for a month', async () => {
    const { id } = await addPrivate();
    const pass = await passFor();
    await age(28);
    expect((await open('/kafka', pass)).status).toBe(200);
    // That was a use.
    await age(28);
    expect((await open('/kafka', pass)).status).toBe(200);
    await age(31);
    expect((await open('/kafka', pass)).status).toBe(404);

    const another = await passFor();
    await change(id, { link: 'ack' });
    expect((await open('/ack', another)).status).toBe(200);
    expect((await open('/kafka', another)).status).toBe(404);
    await user.ask('POST', '/account/sign-out');
    expect((await open('/ack', another)).status).toBe(404);

    user = await signedInClient();
    const last = await passFor('ack');
    await user.ask('DELETE', `/render/pages/${id}`);
    await addPrivate({ link: 'ack', html: 'another' });
    expect((await open('/ack', last)).status).toBe(404);
    const left = await env.DB.prepare('SELECT count(*) AS count FROM render_passes').first('count');
    expect(left).toBe(0);
  });

  it('is found by the app where everybody finds it once it is public', async () => {
    const { id } = await addPrivate();
    await change(id, { isPublic: true });
    expect(await findUrl()).toBe('/kafka');
    const unknown = await user.ask('POST', '/render/open', { link: 'none' });
    expect(unknown.error?.code).toBe('not_found');
  });

  it('opens also when a page at this address has set cookies of the same name, and when nothing can be written', async () => {
    await addPrivate();
    const { Cookie } = await passFor();
    expect((await open('/kafka', { Cookie: `__Secure-page=x; ${Cookie}` })).status).toBe(200);
    await age(2);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const full = {
      prepare: (sql: string) =>
        sql.startsWith('UPDATE') ? expect.unreachable() : env.DB.prepare(sql),
    } as unknown as D1Database;
    const request = new Request('https://render.example/kafka', { headers: { ...OPENED, Cookie } });
    expect((await sendPublic(request, { ...env, DB: full })).status).toBe(200);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('is found by the name of its file as well: whatever is there, the browser goes to the real address', async () => {
    await addPrivate();
    const pass = await passFor();
    for (const [path, better] of [
      ['/kafka.html?a=1', '/kafka?a=1'],
      ['/Kafka.HTM', '/kafka'],
      ['/none.html', '/none'],
    ] as const) {
      const answer = await visit(path, { headers: { ...OPENED, ...pass }, redirect: 'manual' });
      expect([answer.status, answer.headers.get('Location')], path).toEqual([302, better]);
    }
  });

  it('gives a ticket to nobody but him, in the app', async () => {
    const program = await startProgram();
    user = await signedInClient();
    await addPrivate();
    const body = { link: 'kafka' };
    expect((await program.send('POST', '/render/open', body)).status).toBe(403);
    for (const origin of ['http://render.localhost', 'https://evil.example', 'null']) {
      const answer = await user.send('POST', '/render/open', body, { Origin: origin });
      expect(answer.status, origin).toBe(403);
    }
    const count = await env.DB.prepare('SELECT count(*) AS count FROM render_passes').first(
      'count',
    );
    expect(count).toBe(0);
  });

  it('looks exactly like what does not exist, whoever asks for it in whichever way', async () => {
    await addPrivate();
    await addPrivate({ link: 'archived', isArchived: true });
    const once = await add({ link: 'once-public' });
    await change(once.id, { isPublic: false });
    const cookies = [...user.memory().cookies].map(([name, value]) => `${name}=${value}`);
    const ways: RequestInit[] = [
      {},
      { headers: OPENED },
      { headers: { ...OPENED, Cookie: '__Secure-page=abc' } },
      // He himself, when the browser sends along what it has.
      { headers: { ...OPENED, Cookie: cookies.join('; '), 'X-Session': user.memory().half ?? '' } },
      { method: 'HEAD', headers: OPENED },
      { method: 'POST', body: 'x' },
      { headers: { 'If-None-Match': `"${once.sha256}"`, Range: 'bytes=0-1' } },
    ];
    for (const init of ways) {
      const answerTo = async (path: string) => {
        const { asked, db } = watched();
        const answer = await sendPublic(new Request(`https://render.example${path}`, init), {
          ...env,
          DB: db,
        });
        const headers = [...answer.headers].map(([name, value]) => [
          name,
          value.replace(path.split(/[./]/)[1]!, 'asked'),
        ]);
        return [answer.status, headers, await answer.text(), asked];
      };
      for (const [suffix, more] of [
        ['', ''],
        ['.html', ''],
        ['', '/x'],
      ] as const) {
        const expected = await answerTo(`/no-such-page${suffix}${more}`);
        // With another name, the browser goes on, whatever is there.
        expect(expected[0]).toBe(suffix && init.method !== 'POST' ? 302 : 404);
        for (const link of ['kafka', 'archived', 'once-public']) {
          expect(await answerTo(`/${link}${suffix}${more}`), link).toEqual(expected);
        }
      }
    }
  });

  it('never gives or takes the session of HaoStudy', async () => {
    await addPrivate();
    await add({ link: 'redis' });
    const pass = await passFor();
    for (const path of ['/kafka', '/redis', '/none', await findUrl()]) {
      const answer = await open(path, pass);
      expect(answer.headers.get('Set-Cookie') ?? '', path).not.toMatch(/session/i);
    }
    // The pass opens nothing of the app.
    const value = pass.Cookie.split('=')[1]!;
    for (const headers of [
      ['Cookie', `haostudy_session=${value}`],
      ['Authorization', `Bearer ${value}`],
    ] as const) {
      const answer = await exports.default.fetch(
        new Request('http://localhost/api/v1/render/pages', { headers: [[...headers]] }),
      );
      expect(answer.status).toBe(401);
    }
  });
});

describe('what a private page remembers', () => {
  const OPENED = { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document' };
  interface Given {
    token: string;
    version: number;
    texts: Record<string, string>;
    html: string;
  }
  let pass: string;
  /** Opens it again and again, as the browser does. */
  const openPage = async (path = '/kafka') => {
    const html = await (await visit(path, { headers: { ...OPENED, Cookie: pass } })).text();
    const [, given = ''] = /<script data-given="([^"]*)">/.exec(html)!;
    return {
      html,
      given: JSON.parse(given.replaceAll('&quot;', '"').replaceAll('&amp;', '&')) as Given,
    };
  };
  const openFirst = async (link = 'kafka') => {
    const { url } = await user.ask<{ url: string }>('POST', '/render/open', { link });
    const { pathname, search } = new URL(url);
    const answer = await visit(pathname + search, { headers: OPENED, redirect: 'manual' });
    pass = answer.headers.get('Set-Cookie')!.split(';')[0]!;
    return openPage(`/${link}`);
  };
  /** As the script in the page does. */
  const send = async (content: object) => {
    const answer = await visit('/.memory', { method: 'POST', body: JSON.stringify(content) });
    expect(answer.headers.get('Access-Control-Allow-Origin')).toBe('*');
    return { status: answer.status, ...(await answer.json<Partial<Given>>()) };
  };
  const stored = async () => (await openPage()).given.texts;

  it('is there the next time, and takes in what each computer adds', async () => {
    await addPrivate();
    const { given } = await openFirst();
    expect(given).toMatchObject({ version: 0, texts: {}, html: (await store(HTML)).slice(0, 8) });
    const { token } = given;
    // Somebody has to be able to write anything there.
    const changes = {
      'l:a': '{"x":"</script> & \\"🎯\\""}',
      'f:box\nđã học': 'true',
      'l:__proto__': 'own',
    };
    expect(await send({ token, version: 0, changes })).toEqual({ status: 200, version: 1 });
    expect(await stored()).toEqual(changes);

    // Another computer knows nothing of that.
    const other = { token, version: 0, changes: { 'l:b': '2' } };
    expect(await send(other)).toEqual({ status: 409, version: 1, texts: changes });
    expect(await send({ ...other, version: 1 })).toEqual({ status: 200, version: 2 });
    expect(await send({ token, version: 2 })).toEqual({ status: 200, version: 2 });
    expect(await send({ token, version: 1 })).toMatchObject({
      status: 200,
      version: 2,
      texts: { 'l:b': '2' },
    });
    // When it is closed, it cannot ask again.
    const last = { token, version: 0, changes: { 'l:a': null, 'l:c': '3' }, isLast: true };
    expect(await send(last)).toEqual({ status: 200, version: 3 });
    const { 'l:a': _, ...rest } = changes;
    expect(await stored()).toEqual({ ...rest, 'l:b': '2', 'l:c': '3' });
  });

  it('brings together what a page sends that is being closed with what it has not heard of', async () => {
    await addPrivate();
    const { token } = (await openFirst()).given;
    const plan = (steps: object) => ({ 'l:plan': JSON.stringify(steps) });
    await send({
      token,
      version: 0,
      changes: { ...plan({ a: true }), 'l:old': 'x', 'f:note': 'one' },
    });
    // Another computer has gone on meanwhile.
    await send({
      token,
      version: 1,
      changes: { ...plan({ a: true, b: true }), 'f:note': 'one\ntwo' },
    });
    const last = {
      token,
      version: 1,
      changes: { ...plan({ c: true }), 'l:old': null, 'f:note': 'one\nthree' },
      bases: { ...plan({ a: true }), 'l:old': 'x', 'f:note': 'one' },
      isLast: true,
    };
    expect(await send(last)).toEqual({ status: 200, version: 3 });
    expect(await stored()).toEqual({ ...plan({ b: true, c: true }), 'f:note': 'one\nthree\ntwo' });
    // Many at the same moment, and none of them is lost.
    const answers = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        send({ token, version: 3, changes: { [`l:${index}`]: 'x' }, isLast: true }),
      ),
    );
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(Object.keys(await stored())).toEqual(
      expect.arrayContaining(['l:0', 'l:1', 'l:2', 'l:3']),
    );
  });

  it('stays when the HTML is replaced, renamed, archived or public for a while, and goes with the page', async () => {
    const { id, sha256 } = await addPrivate();
    const { given } = await openFirst();
    const { token } = given;
    await send({ token, version: 0, changes: { 'l:a': '1' } });
    for (const changes of [
      { title: 'ACK' },
      { isArchived: true },
      { sha256: await store('<!doctype html><p>longer') },
      { isPublic: true },
    ]) {
      await change(id, changes);
    }
    // Nobody else gets anything of it, and nothing runs there that is not in the HTML.
    expect(await seen('/kafka')).toBe('<!doctype html><p>longer');
    await change(id, { isPublic: false });
    const now = await openPage();
    expect(now.given).toMatchObject({ version: 1, texts: { 'l:a': '1' } });
    expect(now.given.html).not.toBe(given.html);
    expect(withoutScript(now.html)).toBe('<!doctype html><p>longer');
    // The stored HTML has nothing of it.
    expect(await (await user.send('GET', `/backup/files/${sha256}`)).text()).toBe(HTML);

    await user.ask('DELETE', `/render/pages/${id}`);
    expect(await send({ token, version: 1, changes: { 'l:a': '2' } })).toEqual({ status: 404 });
    const left = await env.DB.prepare('SELECT count(*) AS count FROM render_memory').first('count');
    expect(left).toBe(0);
  });

  it('belongs to one page, and opens with nothing but the token of its script', async () => {
    await addPrivate();
    await addPrivate({ link: 'salary', html: 'secret' });
    const { given } = await openFirst('salary');
    await send({ token: given.token, version: 0, changes: { 'l:a': 'mine' } });
    const kafka = await openFirst('kafka');
    expect(kafka.given.texts).toEqual({});
    expect(kafka.given.token).not.toBe(given.token);
    // Whoever has the token cannot open the page with it: a script of the page knows it.
    const cookie = { Cookie: `__Secure-page=${kafka.given.token}` };
    expect((await visit('/kafka', { headers: { ...OPENED, ...cookie } })).status).toBe(404);
    for (const token of ['', 'x', pass.split('=')[1]!]) {
      expect(await send({ token, version: 0, changes: { 'l:a': '1' } })).toEqual({ status: 404 });
    }
    for (const body of [
      '',
      'null',
      '[]',
      '{"token":1}',
      JSON.stringify({ token: given.token, version: 1, changes: { a: 1 } }),
    ]) {
      expect((await visit('/.memory', { method: 'POST', body })).status, body).toBe(404);
    }
    expect((await visit('/.memory')).status).toBe(404);
    await user.ask('POST', '/account/sign-out');
    expect(await send({ token: given.token, version: 1 })).toEqual({ status: 404 });
  });

  it('reads no more than it needs of what somebody sends', async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull: (controller) => {
        sent++;
        controller.enqueue(new Uint8Array(64 * 1024).fill(97));
      },
    });
    const init = { method: 'POST', body: endless, duplex: 'half' };
    expect((await visit('/.memory', init)).status).toBe(413);
    expect(sent).toBeLessThan(40);
  });

  it('has room for 200,000 letters, and keeps what is there when it is more', async () => {
    await addPrivate();
    const { token } = (await openFirst()).given;
    const long = 'đ'.repeat(150_000);
    expect(await send({ token, version: 0, changes: { 'l:a': long } })).toMatchObject({
      status: 200,
    });
    expect(await send({ token, version: 1, changes: { 'l:b': long } })).toEqual({ status: 413 });
    expect(await send({ token, version: 1, changes: { 'l:b': 'x'.repeat(900_000) } })).toEqual({
      status: 413,
    });
    expect(Object.keys(await stored())).toEqual(['l:a']);
    expect(await send({ token, version: 1, changes: { 'l:a': null, 'l:b': long } })).toMatchObject({
      status: 200,
    });
    expect(Object.keys(await stored())).toEqual(['l:b']);
  });

  it.each([
    ['after the doctype', '<!DOCTYPE html>', '\n<html>…</html>'],
    [
      'also with comments and an empty line in front',
      '\n<!-- a --> <!-- <!doctype x> -->\n<!doctype html>',
      '<title>x</title>',
    ],
    ['also after a line for XML', '<?xml version="1.0"?>\n<!DOCTYPE html>', '<p>x'],
    ['at the beginning when there is none', '', '<!-- a --><html><p>x</p></html>'],
    ['behind the mark for the order of bytes', '\uFEFF<!doctype html>', '<p>đ'],
    ['in an empty page', '', ''],
    ['in a large one', '<!doctype html>', `<p>${'Tiếng Việt 🎯 '.repeat(20_000)}`],
    ['quickly, whatever stands in front', '', '<!--a-->'.repeat(5_000)],
  ])('the script stands %s, and nothing else is different', async (_, before, after) => {
    if (before + after === '') return;
    await addPrivate({ html: before + after });
    const { html } = await openFirst();
    // Reading a body as text takes that mark away.
    expect(html.startsWith(`${before.replace('\uFEFF', '')}<script data-given=`)).toBe(true);
    expect(withoutScript(html)).toBe((before + after).replace('\uFEFF', ''));
  });

  it('is saved with few rows, and needs no more than one look to open the page', async () => {
    await addPrivate();
    const { token } = (await openFirst()).given;
    const work = async (path: string, init: RequestInit) => {
      const { asked, db } = watched();
      const request = new Request(`https://render.example${path}`, init);
      expect((await sendPublic(request, { ...env, DB: db })).status).toBe(200);
      return (asked as [string, number, number][]).map(([, read, written]) => [read, written]);
    };
    const body = JSON.stringify({ token, version: 0, changes: { 'l:a': '1' } });
    const saving = await work('/.memory', { method: 'POST', body });
    expect(saving).toHaveLength(2);
    expect(saving.flat().reduce((sum, count) => sum + count)).toBeLessThan(12);
    const opening = await work('/kafka', { headers: { ...OPENED, Cookie: pass } });
    expect(opening).toHaveLength(2);
    expect(opening.flat().reduce((sum, count) => sum + count)).toBeLessThan(12);
  });
});

/** The HTML as it was stored, of a page that came with our script. */
const withoutScript = (html: string): string =>
  html.replace(/<script data-given="[^"]*">.*?<\/script>/s, '');

/** A database that notes what it is asked, and how much it has to read for that. */
function watched() {
  const asked: unknown[] = [];
  const watch = (statement: D1PreparedStatement, sql: string): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, name) {
        if (name === 'bind') return (...values: unknown[]) => watch(target.bind(...values), sql);
        return async () => {
          const answer = await target.all();
          asked.push([sql, answer.meta.rows_read, answer.meta.rows_written]);
          return name === 'first' ? (answer.results[0] ?? null) : answer;
        };
      },
    });
  const db = {
    prepare: (sql: string) => watch(env.DB.prepare(sql), sql),
  } as unknown as D1Database;
  return { asked, db };
}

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
      // So that no script finds it in the browser once it is private.
      vary: 'Sec-Fetch-Dest',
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
      '/life/api/v1/workspace',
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
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = { prepare: () => expect.unreachable() } as unknown as D1Database;
    const ask = (path: string) =>
      sendPublic(new Request(`https://render.example${path}`), { ...env, DB: broken });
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
