import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RenderPage, RenderPages } from '@/contract';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { signedInClient, type Client } from '../../testing/client';
import { startProgram, type Program } from '../../testing/program';
import { concept } from '../../testing/records';

interface Page extends RenderPage {
  url: string;
  address: string;
  version: string;
  html?: string;
  next?: number | null;
  notes?: string[];
  isNew?: boolean;
}

const HTML = '<!doctype html><title>Lộ trình 🎯</title><p>Một</p><!-- more -->';

let program: Program;
let user: Client;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  user = await signedInClient();
  ai = await startWriter();
});

const save = (input: object, job = 'Roadmap') =>
  ai.use<Page>('save_render_page', { job, ...input });
const add = (input: object = {}) => save({ title: 'Lộ trình', html: HTML, ...input });
const read = async (id: string) => {
  const { content } = await ai.client.callTool({
    name: 'list_render_pages',
    arguments: { id },
  });
  return JSON.parse((content as { text: string }[])[0]!.text) as Page;
};
const pages = async () => (await user.ask<RenderPages>('GET', '/render/pages')).pages;
/** Without what every change does, and without who can open it. */
const asMade = ({ id, title, link, sha256, createdAt }: RenderPage) =>
  [id, title, link, sha256, createdAt].join(' ');
const change = (id: string, patch: object) =>
  user.ask<RenderPage>('PATCH', `/render/pages/${id}`, patch);
const undo = (job: string, bringBack = false) =>
  ai.use<{ stays: { title: string; stays: { because: string; fields: string[] } }[] }>(
    'undo_ai_job',
    { job, bringBack },
  );
/** Somebody without a password. */
const stranger = async (path: string) => {
  const answer = await exports.Pages.fetch(new Request(`https://render.example/${path}`));
  return answer.ok ? answer.text() : answer.status;
};

describe('an AI', () => {
  it('adds a page, which only the user can open, and once when it asks twice', async () => {
    const page = await add();
    expect(page).toMatchObject({
      link: 'lo-trinh',
      url: 'http://localhost/render#open=lo-trinh',
      isPublic: false,
      isNew: true,
    });
    expect(await add()).toMatchObject({ id: page.id, isNew: false });
    expect(await add({ html: 'another' })).toMatchObject({ link: 'lo-trinh-2' });
    expect(await pages()).toHaveLength(2);
    expect(await stranger('lo-trinh')).toBe(404);
    for (const id of [page.id, page.link, page.url, page.address]) {
      expect((await read(id)).html, id).toBe(HTML);
    }
  });

  it('never decides who can open one, neither with a tool nor with a key', async () => {
    const page = await add();
    for (const input of [
      { id: page.id, isPublic: true },
      { title: 'x', html: 'x', isPublic: true },
    ]) {
      expect((await save(input)).error).toContain('Nobody but the user decides who can open');
    }
    const asked = { isPublic: true, title: 'Mine' };
    const { error } = await program.ask('PATCH', `/render/pages/${page.id}`, asked);
    expect(error?.code).toBe('forbidden');
    expect((await program.ask('POST', '/render/open', { link: page.link })).error?.code).toBe(
      'forbidden',
    );
    await change(page.id, { isPublic: true });
    const hidden = await program.ask('PATCH', `/render/pages/${page.id}`, { isPublic: false });
    expect(hidden.error?.code).toBe('forbidden');
    expect(await pages()).toMatchObject([{ title: 'Lộ trình', isPublic: true }]);
  });

  it('changes a passage, and all of it only when it has read what is there', async () => {
    const { id, version } = await add();
    const more = await save({ id, find: '<!-- more -->', html: '<p>Hai $& 🎉</p>' });
    expect((await read(id)).html).toBe(HTML.replace('<!-- more -->', () => '<p>Hai $& 🎉</p>'));
    for (const [input, message] of [
      [{ find: '<p>', html: '<b>' }, 'more than once'],
      [{ find: '<!-- more -->', html: 'x' }, 'nowhere'],
      [{ html: 'All new' }, 'say which one you have read'],
      [{ html: 'All new', version }, 'not the one that you have read'],
      [{ html: ' ', version: more.version }, 'empty'],
    ] as const) {
      expect((await save({ id, ...input })).error).toContain(message);
    }
    await save({ id, html: 'All new', version: more.version });
    expect(await read(id)).toMatchObject({ html: 'All new' });
    // As it has learned it when he connected it.
    expect((await save({ id, isArchived: true })).error).toContain('has no archive any more');
  });

  it('leaves the link of a public page alone, and says who sees other HTML', async () => {
    const { id, version } = await add();
    await change(id, { isPublic: true });
    expect((await save({ id, link: 'other' })).error).toContain('This page is public');
    const { notes } = await save({ id, html: 'New', version });
    expect(notes).toEqual([expect.stringContaining('everybody who has its link')]);
    expect(await stranger('lo-trinh')).toBe('New');
  });

  it('lists the concepts that he has shared among the pages, and cannot end that', async () => {
    await program.store([concept('cpt_a', { title: 'Nhóm 🎯' }), concept('cpt_b')]);
    const page = await add();
    await env.DB.prepare(`UPDATE render_pages SET created_at = '2020-01-01T00:00:00.000Z'`).run();
    await user.ask('PUT', '/sharing/cpt_a');
    const { content } = await ai.client.callTool({ name: 'list_render_pages', arguments: {} });
    expect(JSON.parse((content as { text: string }[])[0]!.text)).toMatchObject({
      items: [
        {
          kind: 'concept',
          id: 'cpt_a',
          title: 'Nhóm 🎯',
          workspace: 'tech',
          url: 'http://localhost/tech/concepts/cpt_a',
          address: 'http://render.localhost/cpt_a',
          isPublic: true,
        },
        { kind: 'page', id: page.id, isPublic: false },
      ],
      total: 2,
      next: null,
    });
    expect((await program.ask('DELETE', '/sharing/cpt_a')).error?.code).toBe('forbidden');
  });

  it('reads a long page in parts, without cutting an emoji', async () => {
    const html = `<!doctype html>${'🎯 Kafka '.repeat(9_000)}`;
    const { id } = await add({ html });
    let all = '';
    for (let from: number | null = 0; from !== null;) {
      const { content } = await ai.client.callTool({
        name: 'list_render_pages',
        arguments: { id, from },
      });
      const part = JSON.parse((content as { text: string }[])[0]!.text) as Page;
      all += part.html;
      from = part.next ?? null;
    }
    expect(all).toBe(html);
  });
});

/** As if he had ticked something there. */
const tick = (id: string, on: string) =>
  env.DB.prepare(`INSERT INTO render_memory VALUES (?1, '{"l:plan":"{}"}', 1, ?2)`)
    .bind(id, on)
    .run();

describe('its job is taken back', () => {
  it('with every page as it was: HTML, name, and what was deleted, for the user alone', async () => {
    const [changed, deleted] = [
      await add({ link: 'a' }),
      await add({ link: 'b', html: '<p>Xoá 🗑️</p>' }),
    ];
    await change(deleted.id, { isPublic: true });
    const before = (await pages()).map(asMade);

    const job = 'Clean up';
    await save({ id: changed.id, title: 'Khác', link: 'khac' }, job);
    await save({ id: changed.id, html: 'All new', version: changed.version }, job);
    const gone = await ai.use('delete_render_page', { id: 'b', job });
    await save({ title: 'Mới', html: 'x', link: 'a' }, job);
    expect((await pages()).map(({ link }) => link).toSorted()).toEqual(['a', 'khac']);

    expect((await undo(gone.job)).stays).toEqual([]);
    const after = await pages();
    expect(after.map(asMade)).toEqual(before);
    expect(after.every(({ isPublic }) => !isPublic)).toBe(true);
    expect(await stranger('b')).toBe(404);
    expect((await read('a')).html).toBe(HTML);

    await undo(gone.job, true);
    expect((await pages()).map(({ title }) => title).toSorted()).toEqual(['Khác', 'Mới']);
  });

  it('with what he has ticked there, also long ago, when an AI has deleted the page', async () => {
    const page = await add();
    const other = await add({ link: 'other' });
    await tick(page.id, '2020-01-02');
    const { job } = await ai.use<{ job: string }>('delete_render_page', {
      id: page.id,
      job: 'Tidy up',
    });
    expect(await pages()).toHaveLength(1);
    // That tidies up what is left of pages that are gone.
    await user.ask('POST', '/render/open', { link: other.link });
    await undo(job);
    expect(await pages()).toHaveLength(2);
    const count = () =>
      env.DB.prepare('SELECT count(*) AS count FROM render_memory').first('count');
    expect(await count()).toBe(1);
    // When he does it himself, in the app, it is gone for good.
    await user.ask('DELETE', `/render/pages/${page.id}`);
    expect(await count()).toBe(0);
  });

  it('without a page that he has used since, which can go again once it has come back', async () => {
    const job = 'Roadmaps';
    const used = await save({ title: 'Lộ trình', html: HTML }, job);
    await save({ title: 'Never opened', html: 'x' }, job);
    await tick(used.id, '2027-01-02');
    const { stays } = await undo(used.job);
    expect(stays).toMatchObject([
      { title: 'Lộ trình', stays: { because: 'changed', fields: ['remembered'] } },
    ]);
    expect(await pages()).toMatchObject([{ id: used.id }]);

    const gone = await ai.use('delete_render_page', { id: used.id, job: 'Delete' });
    await undo(gone.job);
    expect((await undo(gone.job, true)).stays).toEqual([]);
    expect(await pages()).toEqual([]);
  });

  it('also when two pages have got the links of each other, or one is taken by now', async () => {
    const [one, two, three] = [
      await add({ link: 'one' }),
      await add({ link: 'two' }),
      await add({ link: 'three' }),
    ];
    const job = 'Names';
    await save({ id: one.id, link: 'x' }, job);
    await save({ id: two.id, link: 'one' }, job);
    await save({ id: one.id, link: 'two' }, job);
    await save({ id: three.id, link: 'four' }, job);
    const gone = await ai.use('delete_render_page', { id: 'four', job });
    await change((await add({ title: 'Của tôi' })).id, { link: 'three' });
    const { stays } = await undo(gone.job);
    expect(stays.map(({ title, stays: { fields } }) => [title, fields])).toEqual([
      ['Lộ trình', ['link']],
    ]);
    const now = new Map((await pages()).map(({ id, link }) => [id, link]));
    expect([one, two, three].map(({ id }) => now.get(id))).toEqual(['one', 'two', undefined]);
  });

  it('without what the user has done since, and says what that is', async () => {
    const old = await add({ link: 'old' });
    const job = 'Change';
    const mine = await save({ title: 'Của AI', html: 'x', link: 'new' }, job);
    const shared = await save({ title: 'Shared', html: 'y', link: 'shared' }, job);
    await save({ id: old.id, title: 'AI', link: 'ai' }, job);
    await change(mine.id, { title: 'Của tôi' });
    await change(shared.id, { isPublic: true });
    await change(old.id, { title: 'Tôi đặt' });

    const { stays } = await undo(mine.job);
    expect(
      stays.map(({ title, stays: { fields } }) => `${title}: ${fields.join()}`).toSorted(),
    ).toEqual(['Của tôi: title', 'Shared: isPublic', 'Tôi đặt: title']);
    expect((await pages()).map(({ title, link }) => `${title}: ${link}`).toSorted()).toEqual([
      'Của tôi: new',
      'Shared: shared',
      'Tôi đặt: old',
    ]);
  });

  it('but HTML that only he could see does not become public by that', async () => {
    const [plan, known] = [await add({ link: 'plan' }), await add({ link: 'known' })];
    await change(known.id, { isPublic: true });
    const job = 'Take out what is private';
    await save({ id: plan.id, title: 'Plan', html: 'clean', version: plan.version }, job);
    const last = await save({ id: known.id, html: 'clean', version: known.version }, job);
    await change(plan.id, { isPublic: true });

    const { stays } = await undo(last.job);
    expect(stays.map(({ stays: { fields } }) => fields)).toEqual([['isPublic']]);
    expect((await pages()).map(({ title }) => title)).toEqual(['Lộ trình', 'Lộ trình']);
    expect(await stranger('plan')).toBe('clean');
    // Everybody could read this one before.
    expect(await stranger('known')).toBe(HTML);

    await change(plan.id, { isPublic: false });
    expect((await undo(last.job)).stays).toEqual([]);
    expect((await read('plan')).html).toBe(HTML);
    await change(plan.id, { isPublic: true });
    expect((await undo(last.job, true)).stays.map(({ stays: { fields } }) => fields)).toEqual([
      ['isPublic'],
    ]);
    expect(await stranger('plan')).toBe(HTML);
  });
});
