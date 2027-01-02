import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type {
  PublicConcept,
  PublicDrawing,
  RecordChange,
  RenderPages,
  SharedConcepts,
  TrashPage,
} from '@/contract';
import {
  attachmentUrl,
  documentIdFor,
  GRAPH_FORMAT,
  MINDMAP_FORMAT,
  type DocBlock,
  type DrawingContent,
  type Graph,
  type Space,
} from '@/domain';
import { signedInClient, type Client } from '../testing/client';
import { startProgram, type Program } from '../testing/program';
import { concept, connection, drawing, kind, removal } from '../testing/records';
import { sceneOf } from '../testing/scene';
import { inSpace } from '../workspaces/spaces';
import { activateWorkspace, createWorkspace } from '../workspaces/workspaces';
import { sendPublic } from './send';

const READER = '<!doctype html><html><head><title>Page</title></head><body></body></html>';
const ASSETS = { fetch: async () => new Response(READER) } as unknown as Fetcher;

let program: Program;
/** He himself, in the app. */
let user: Client;
beforeEach(async () => {
  program = await startProgram();
  user = await signedInClient();
});

const share = (id: string, by = user) => by.ask('PUT', `/sharing/${id}`);
const stop = (id: string) => user.ask('DELETE', `/sharing/${id}`);
const shared = async () =>
  (await user.ask<SharedConcepts>('GET', '/sharing')).conceptIds.toSorted();

/** Somebody without a password. */
const visit = (path: string, init?: RequestInit, db = env.DB) =>
  sendPublic(new Request(`http://render.localhost${path}`, init), { ...env, DB: db, ASSETS });
const statusOf = async (path: string) => (await visit(path)).status;
/** What the page is made from. */
async function readPage(id: string): Promise<{ html: string; page: PublicConcept }> {
  const html = await (await visit(`/${id}`)).text();
  const [, json = ''] = /<script type="application\/json" id="content">(.*?)<\/script>/s.exec(
    html,
  )!;
  return { html, page: JSON.parse(json) as PublicConcept };
}
const readDrawing = async (path: string) => (await visit(path)).json<PublicDrawing>();

const block = (type: string, props: DocBlock['props'] = {}, text?: string): DocBlock => ({
  id: 'blk_0123456789ab',
  type,
  props,
  ...(text !== undefined && { content: [{ type: 'text', text, styles: {} }] }),
  children: [],
});
/** A concept with this page. */
const withPage = (
  id: string,
  blocks: readonly DocBlock[],
  more: Parameters<typeof concept>[1] = {},
): RecordChange[] => {
  const documentId = documentIdFor(id);
  const dates = { createdAt: '2026-01-02T03:04:05.678Z', updatedAt: '2026-01-02T03:04:05.678Z' };
  return [
    {
      table: 'documents',
      id: documentId,
      value: {
        id: documentId,
        format: 'blocks',
        formatVersion: 1,
        blocks: JSON.stringify(blocks),
        plainText: 'plain',
        ...dates,
      },
    },
    concept(id, { documentId, ...more }),
  ];
};
const drawn = (id: string, format: string, scene: object, files = {}): RecordChange =>
  drawing(
    id,
    JSON.stringify({
      format,
      formatVersion: 1,
      scene: scene as never,
      files,
      plainText: 'Plain words',
    } satisfies DrawingContent),
  );
async function upload(name: string, type = 'image/png', content = name): Promise<string> {
  const response = await program.send(
    'POST',
    `/files?name=${encodeURIComponent(name)}`,
    new TextEncoder().encode(content).buffer,
    { 'Content-Type': type },
  );
  return (await response.json<{ id: string }>()).id;
}

describe('the user', () => {
  it('shares a concept, stops that, and gets the same link again', async () => {
    await program.store(withPage('cpt_a', [block('paragraph', {}, 'Words')], { title: 'Kafka' }));
    expect(await statusOf('/cpt_a')).toBe(404);
    const answer = { link: 'http://render.localhost/cpt_a', hasCropped: false };
    for (let time = 0; time < 2; time++) expect(await share('cpt_a')).toEqual(answer);
    expect(await user.ask('GET', '/sharing')).toEqual({
      address: 'http://render.localhost',
      conceptIds: ['cpt_a'],
    });
    expect((await readPage('cpt_a')).page).toMatchObject({ id: 'cpt_a', title: 'Kafka' });
    for (let time = 0; time < 2; time++) expect(await stop('cpt_a')).toEqual({ done: true });
    expect(await shared()).toEqual([]);
    expect(await statusOf('/cpt_a')).toBe(404);
    await share('cpt_a');
    expect(await statusOf('/cpt_a')).toBe(200);
  });

  it('shares only what exists, and each workspace knows its own', async () => {
    const life = await program.startLife();
    const inLife = await signedInClient({ base: '/life' });
    await life.store([concept('cpt_money')]);
    expect((await share('cpt_money', user)).error?.code).toBe('not_found');
    await share('cpt_money', inLife);
    expect((await inLife.ask<SharedConcepts>('GET', '/sharing')).conceptIds).toEqual(['cpt_money']);
    user = await signedInClient();
    expect(await shared()).toEqual([]);
    expect((await readPage('cpt_money')).page.title).toBe('cpt_money');
  });

  it('sees in Render what he has shared in both workspaces, and nothing that is private', async () => {
    const life = await program.startLife();
    await life.store([concept('cpt_money', { title: 'Tiền 🎯' })]);
    await program.store([concept('cpt_a', { title: 'Kafka' }), concept('cpt_b')]);
    const listed = async () => (await user.ask<RenderPages>('GET', '/render/pages')).concepts;
    expect(await listed()).toEqual([]);
    await share('cpt_money', await signedInClient({ base: '/life' }));
    user = await signedInClient();
    await share('cpt_a');
    await env.DB.prepare(
      `UPDATE public_links SET since = '2026-01-01T00:00:00.000Z' WHERE link = 'cpt_money'`,
    ).run();
    expect(await listed()).toEqual([
      {
        id: 'cpt_a',
        title: 'Kafka',
        workspace: 'tech',
        since: expect.stringMatching(/^20/),
        updatedAt: expect.stringMatching(/^20/),
      },
      expect.objectContaining({ id: 'cpt_money', title: 'Tiền 🎯', workspace: 'life' }),
    ]);

    // From Render, which is in no workspace, it ends in both.
    await stop('cpt_money');
    expect(await statusOf('/cpt_money')).toBe(404);
    await program.store([removal('concepts', 'cpt_a')]);
    expect(await listed()).toEqual([]);
  });

  it('is told when a picture in a drawing is cropped, because strangers get the whole file', async () => {
    const picture = (crop: object | null) => ({
      elements: [{ id: 'p', type: 'image', fileId: 'f', crop }],
    });
    const page = [block('callout', {}), block('drawing', { drawingId: 'drw_x' })];
    await program.store([
      drawn('drw_x', 'excalidraw', picture({ x: 1, y: 1, width: 10, height: 10 })),
      drawn('drw_y', 'excalidraw', picture(null)),
      ...withPage('cpt_a', page),
      ...withPage('cpt_b', [block('drawing', { drawingId: 'drw_y' })]),
    ]);
    expect(await share('cpt_a')).toMatchObject({ hasCropped: true });
    expect(await share('cpt_b')).toMatchObject({ hasCropped: false });
  });

  it('is the only one who does that: a program with a key and an AI are refused', async () => {
    await program.store([concept('cpt_a')]);
    for (const [method, path] of [
      ['GET', '/sharing'],
      ['PUT', '/sharing/cpt_a'],
      ['DELETE', '/sharing/cpt_a'],
      ['GET', '/backup/tables/public_links'],
    ] as const) {
      const { status } = await program.send(method, path);
      expect(status, `${method} ${path}`).toBe(path.startsWith('/backup') ? 404 : 403);
    }
    expect(await statusOf('/cpt_a')).toBe(404);
  });
});

describe('what ends it', () => {
  beforeEach(async () => {
    await program.store([
      ...withPage('cpt_a', [block('paragraph', {}, 'Words')]),
      concept('cpt_b'),
    ]);
    await share('cpt_a');
    await share('cpt_b');
  });

  it('deleting the concept, and it is private when it comes back', async () => {
    await program.store([removal('concepts', 'cpt_a')]);
    expect(await shared()).toEqual(['cpt_b']);
    expect(await statusOf('/cpt_a')).toBe(404);
    await program.store([concept('cpt_a', { documentId: 'doc_cpt_a' })]);
    expect(await statusOf('/cpt_a')).toBe(404);
    expect(await shared()).toEqual(['cpt_b']);
  });

  it('deleting it as a program, and bringing it back from the trash', async () => {
    await program.ask('DELETE', '/concepts/cpt_a');
    expect(await statusOf('/cpt_a')).toBe(404);
    const { entries } = await program.ask<TrashPage>(
      'GET',
      `/workspaces/${program.workspaceId}/trash`,
    );
    const answer = await program.ask('POST', `/trash/${entries[0]!.step}/restore`);
    expect(answer.error).toBeUndefined();
    expect(await program.ask('GET', '/concepts/cpt_a')).toMatchObject({ id: 'cpt_a' });
    expect(await statusOf('/cpt_a')).toBe(404);
  });

  it('other data in the place of these, also when the data from before come back', async () => {
    const other = await createWorkspace(env.DB, null);
    await activateWorkspace(env.DB, other);
    expect(await statusOf('/cpt_b')).toBe(404);
    await activateWorkspace(env.DB, program.workspaceId);
    expect(await statusOf('/cpt_b')).toBe(404);
    expect(await shared()).toEqual([]);
    await share('cpt_b');
    expect(await statusOf('/cpt_b')).toBe(200);
  });

  it('and nothing but that: a renamed concept stays public', async () => {
    await program.ask('PATCH', '/concepts/cpt_b', { title: 'Another name' });
    expect((await readPage('cpt_b')).page.title).toBe('Another name');
  });
});

describe('what is private', () => {
  const PATHS = ['', '/drw_shown', '/att_shown', '/drw_shown/att_shown', '/'];
  const NAMES = ['cpt_private', 'cpt_stopped', 'cpt_deleted', 'cpt_never'];

  beforeEach(async () => {
    const page = [
      block('drawing', { drawingId: 'drw_shown' }),
      block('image', { url: attachmentUrl('att_shown') }),
    ];
    await program.store([
      drawn('drw_shown', GRAPH_FORMAT, { nodes: [], arrows: [], frames: [], hiddenLineIds: [] }),
      ...['cpt_private', 'cpt_stopped', 'cpt_deleted'].flatMap((id) => withPage(id, page)),
    ]);
    await share('cpt_stopped');
    await stop('cpt_stopped');
    await share('cpt_deleted');
    await program.store([removal('concepts', 'cpt_deleted')]);
  });

  const answerTo = async (path: string, init: RequestInit) => {
    const response = await visit(path, init);
    return {
      status: response.status,
      text: response.statusText,
      headers: [...response.headers],
      body: await response.text(),
    };
  };

  it('looks exactly like what does not exist, whoever asks for it in whichever way', async () => {
    const memory = [...user.memory().cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const ways: RequestInit[] = [
      {},
      { method: 'HEAD' },
      { method: 'POST', body: 'x' },
      { method: 'OPTIONS' },
      { headers: { 'If-None-Match': '"x"', Range: 'bytes=0-1' } },
      // He himself, when the browser sends along what it has.
      { headers: { Cookie: memory, 'X-Session': user.memory().half ?? '' } },
      { headers: { Authorization: `Bearer ${program.session.id}` } },
    ];
    for (const init of ways) {
      const expected = await answerTo('/no-such-page', init);
      expect(expected.status).toBe(404);
      for (const name of NAMES) {
        for (const path of PATHS) {
          expect(await answerTo(`/${name}${path}`, init), `${name}${path}`).toEqual(expected);
        }
      }
    }
  });

  it('is looked for in the same way, so nobody can measure a difference', async () => {
    const workFor = async (path: string) => {
      const asked: unknown[] = [];
      const watch = (statement: D1PreparedStatement, sql: string): D1PreparedStatement =>
        new Proxy(statement, {
          get(target, name) {
            if (name === 'bind')
              return (...values: unknown[]) => watch(target.bind(...values), sql);
            if (name !== 'first' && name !== 'all') throw new Error(`Used ${String(name)}`);
            return async () => {
              const answer = await target.all();
              asked.push([sql, answer.meta.rows_read, answer.meta.rows_written]);
              return name === 'all' ? answer : (answer.results[0] ?? null);
            };
          },
        });
      const db = {
        prepare: (sql: string) => watch(env.DB.prepare(sql), sql),
        batch: () => expect.unreachable(),
      } as unknown as D1Database;
      expect((await visit(path, {}, db)).status).toBe(404);
      return asked;
    };
    const expected = await workFor('/no-such-page');
    expect(expected).toHaveLength(1);
    for (const name of NAMES) {
      for (const path of PATHS) expect(await workFor(`/${name}${path}`), name).toEqual(expected);
    }
  });
});

describe('a page for strangers', () => {
  const SECRETS = {
    topicName: 'Salary talks',
    field: 'From my boss',
    missed: 'I never remember this',
    answer: 'The answer to the question',
    privateName: 'Private concept',
    otherName: 'Nickname',
    fileName: 'passport-of-hao.png',
    lineElsewhere: 'is the boss of',
    conflict: 'The other version',
  };

  it('has what he has written there, and nothing of what stands beside it', async () => {
    const picture = await upload(SECRETS.fileName);
    const topicId = await program.create('/topics', { name: SECRETS.topicName });
    const graph: Partial<Graph> = {
      nodes: [
        { id: 'n1', text: 'Old name', isNamed: true, link: '/concepts/cpt_private' },
        { id: 'n2', text: 'Own words', link: '/concepts/cpt_b', note: 'See [it](/concepts/cpt_b)' },
        { id: 'n3', text: 'Only text' },
      ].map((node, index) => ({
        x: index * 200,
        y: 0,
        width: 160,
        height: 42,
        shape: 'rounded',
        ...node,
      })),
      arrows: [{ id: 'a1', from: 'n1', to: 'n3', text: '', typeId: 'rlt_boss', note: 'Drawn' }],
      frames: [],
      hiddenLineIds: ['rel_hidden'],
    };
    await program.store([
      kind('rlt_uses'),
      kind('rlt_boss'),
      kind('rlt_unused'),
      ...withPage('cpt_b', [block('paragraph', {}, SECRETS.answer)], {
        title: `${SECRETS.privateName} B`,
      }),
      concept('cpt_private', { title: 'Named on the graph' }),
      concept('cpt_elsewhere', { title: SECRETS.privateName }),
      connection('rel_shown', 'cpt_private', 'cpt_b'),
      connection('rel_hidden', 'cpt_b', 'cpt_private', 'rlt_unused'),
      connection('rel_elsewhere', 'cpt_a', 'cpt_elsewhere', 'rlt_unused'),
      drawn('drw_graph', GRAPH_FORMAT, { ...graph, secret: SECRETS.conflict }),
      ...withPage(
        'cpt_a',
        [
          block('paragraph', { note: 'A note of his' }, 'Words <b>of</b> his </script>'),
          {
            ...block('paragraph'),
            content: [
              {
                type: 'link',
                href: '/concepts/cpt_elsewhere',
                content: [{ type: 'text', text: 'a link', styles: {} }],
              },
            ],
          },
          block('question', { href: '/concepts/cpt_question' }),
          block('image', { url: attachmentUrl(picture), name: SECRETS.fileName, caption: 'Me' }),
          block('drawing', { drawingId: 'drw_graph', caption: 'How it works' }),
        ],
        {
          title: 'The page </title>\nwith two lines',
          otherNames: [SECRETS.otherName],
          topicIds: [topicId],
          missed: SECRETS.missed,
          status: 'solid',
          priority: 'high',
          lastResult: 'partly',
          values: { fld_0123456789ab: SECRETS.field },
        },
      ),
      ...withPage('cpt_question', [block('paragraph', {}, SECRETS.answer)], {
        title: 'Why Kafka?',
      }),
    ]);
    await share('cpt_a');

    const { html, page } = await readPage('cpt_a');
    expect(Object.keys(page)).toEqual(['id', 'title', 'blocks']);
    expect(html).toContain('<title>The page &lt;/title> with two lines</title>');
    expect(html.match(/<\/script>/g)).toHaveLength(1);
    expect(page.blocks.map(({ props }) => props)).toEqual([
      { note: 'A note of his' },
      {},
      { href: '', text: 'Why Kafka?' },
      { url: `/cpt_a/${picture}`, caption: 'Me' },
      { drawingId: 'drw_graph', caption: 'How it works' },
    ]);
    const answer = await visit('/cpt_a/drw_graph');
    const text = await answer.text();
    const { content, concepts, lines, kinds } = JSON.parse(text) as PublicDrawing;
    expect(content.scene).toMatchObject({
      nodes: [
        { text: 'Named on the graph', link: '/concepts/concept0' },
        { text: 'Own words', link: '/concepts/concept1', note: 'See it' },
        { text: 'Only text' },
      ],
      arrows: [{ text: '', typeId: 'kind0', note: 'Drawn' }],
    });
    expect(concepts).toEqual([]);
    expect(lines).toMatchObject([{ sourceId: 'concept0', targetId: 'concept1', typeId: 'kind1' }]);
    expect(kinds).toMatchObject([
      { name: 'rlt_boss', inverseName: '' },
      { name: 'rlt_uses', inverseName: '' },
    ]);

    for (const [what, words] of Object.entries(SECRETS)) {
      expect(html, what).not.toContain(words);
      expect(text, what).not.toContain(words);
    }
    for (const sent of [html, text]) {
      expect(sent).not.toMatch(
        /cpt_(?!a\b)|top_|fld_|doc_|rel_|(?<!")rlt_|isNamed|hiddenLineIds|plain|"(status|priority)|high|partly|2026-/,
      );
    }

    // Once that page is public as well, everything leads there.
    await share('cpt_b');
    const again = await readDrawing('/cpt_a/drw_graph');
    expect(again.concepts).toEqual([{ id: 'cpt_b' }]);
    expect(again.content.scene).toMatchObject({
      nodes: [{}, { link: '/concepts/cpt_b', note: 'See [it](/cpt_b)' }, {}],
    });
    expect(again.lines).toMatchObject([{ sourceId: 'concept0', targetId: 'cpt_b' }]);
  });

  it('has mindmaps with the lines between their concepts, and everything open', async () => {
    const branch = (id: string, parent: string | undefined, more: object = {}) => ({
      id,
      text: id,
      ...(parent && { parent }),
      ...more,
    });
    await program.store([
      kind('rlt_uses'),
      concept('cpt_x', { title: 'Present name' }),
      concept('cpt_y', { title: SECRETS.privateName }),
      connection('rel_1', 'cpt_x', 'cpt_y'),
      drawn('drw_map', MINDMAP_FORMAT, {
        secret: SECRETS.conflict,
        branches: [
          branch('root', undefined, { tone: 'red' }),
          branch('x', 'root', {
            link: '/concepts/cpt_x',
            isNamed: true,
            side: 'left',
            isFolded: true,
          }),
          branch('y', 'x', { link: '/concepts/cpt_y', secret: SECRETS.conflict, note: 'N' }),
        ],
        lines: [
          { id: 'l', from: 'x', to: 'root', text: 'own', note: 'L', secret: SECRETS.conflict },
        ],
      }),
      ...withPage('cpt_a', [block('drawing', { drawingId: 'drw_map' })]),
    ]);
    await share('cpt_a');
    const answer = await readDrawing('/cpt_a/drw_map');
    expect(answer.content).toEqual({
      format: MINDMAP_FORMAT,
      files: {},
      scene: {
        branches: [
          { id: 'root', text: 'root', tone: 'red' },
          {
            id: 'x',
            text: 'Present name',
            parent: 'root',
            side: 'left',
            link: '/concepts/concept0',
          },
          { id: 'y', text: 'y', parent: 'x', link: '/concepts/concept1', note: 'N' },
        ],
        lines: [{ id: 'l', from: 'x', to: 'root', text: 'own', note: 'L' }],
      },
    });
    expect(answer.lines).toMatchObject([{ sourceId: 'concept0', targetId: 'concept1' }]);
  });

  it('has of each line only the words and the note that the picture shows', async () => {
    const line = (id: string, sourceId: string, targetId: string, more: object) => {
      const typeId = `rlt_${id}`;
      const change = connection(`rel_${id}`, sourceId, targetId, typeId);
      const value = { ...(change.value as object), directed: true, ...more };
      const words = { name: `${id} name`, inverseName: `${id} inverse` };
      const type = kind(typeId);
      return [
        { ...type, value: { ...(type.value as object), ...words } },
        { ...change, value },
      ] as RecordChange[];
    };
    const ids = ['a', 'b', 'c', 'd'];
    const lines = [
      ...line('down', 'cpt_a', 'cpt_b', { note: 'N1' }),
      ...line('up', 'cpt_c', 'cpt_a', { label: 'L2', note: 'N2' }),
      ...line('own', 'cpt_a', 'cpt_d', { label: 'L3' }),
      ...line('beside', 'cpt_b', 'cpt_c', { label: 'L4' }),
      ...line('noted', 'cpt_c', 'cpt_d', { note: 'N5' }),
    ];
    const at = { x: 0, y: 0, width: 9, height: 9, shape: 'rounded' };
    await program.store([
      ...ids.map((id) => concept(`cpt_${id}`)),
      ...lines,
      drawn('drw_map', MINDMAP_FORMAT, {
        branches: ids.map((id) => ({
          id,
          text: id,
          link: `/concepts/cpt_${id}`,
          ...(id !== 'a' && { parent: 'a' }),
        })),
        lines: [
          { id: 'l1', from: 'b', to: 'c', text: 'W1' },
          { id: 'l2', from: 'b', to: 'gone', text: 'W2', note: 'N6' },
        ],
      }),
      drawn('drw_graph', GRAPH_FORMAT, {
        nodes: [
          { ...at, id: 'a', text: 'a', link: '/concepts/cpt_a' },
          { ...at, id: 'd', text: 'd', link: '/concepts/cpt_d' },
        ],
        arrows: [
          { id: 'a1', from: 'a', to: 'gone', text: 'W3', note: 'N7', typeId: 'rlt_up' },
          { id: 'a2', from: 'a', to: 'd', text: 'W4', typeId: 'rlt_beside' },
        ],
        frames: [],
        hiddenLineIds: [],
      }),
      ...withPage('cpt_page', [
        block('drawing', { drawingId: 'drw_map' }),
        block('drawing', { drawingId: 'drw_graph' }),
      ]),
    ]);
    await share('cpt_page');
    const wordsIn = async (path: string) =>
      [...(await (await visit(path)).text()).matchAll(/"((?:[NLW]\d)|\w+ (?:name|inverse))"/g)]
        .map(([, word]) => word!)
        .toSorted((a, b) => a.localeCompare(b));
    expect(await wordsIn('/cpt_page/drw_map')).toEqual(
      ['down name', 'up inverse', 'L3', 'noted name', 'N5'].toSorted((a, b) => a.localeCompare(b)),
    );
    expect(await wordsIn('/cpt_page/drw_graph')).toEqual(['L3', 'W4']);
  });

  it('has drawings of Excalidraw without what only the program stores, and with the pictures in them', async () => {
    const [used, removed] = [await upload('used.png'), await upload(SECRETS.fileName)];
    const { scene } = sceneOf([
      {
        id: 'a',
        words: 'Client',
        link: '/concepts/cpt_b',
        own: { customData: { note: 'Hi', website: 'http://localhost/secret' } },
      },
      { id: 'b', words: 'Website', link: 'http://localhost:5180/secret' },
    ]);
    const { elements, appState } = scene as unknown as { elements: object[]; appState: object };
    const image = (id: string, fileId: string) => ({
      ...elements[0],
      id,
      type: 'image',
      fileId,
      link: null,
      customData: undefined,
      boundElements: [],
    });
    const content = {
      type: 'excalidraw',
      source: 'https://haostudy.example',
      elements: [
        ...elements,
        image('c', 'file-used'),
        { ...elements[0], id: 'e', type: 'embeddable', link: 'https://example.org/secret' },
        { ...elements[1], id: 'f', text: 'secret', originalText: 'secret', isDeleted: true },
        {
          ...elements[1],
          id: 'g',
          text: 'see cpt_0123\n456789ab',
          originalText: 'see cpt_0123456789ab',
        },
      ],
      appState: { ...appState, viewBackgroundColor: '#fff', name: SECRETS.conflict },
    };
    await program.store([
      concept('cpt_b', { title: SECRETS.privateName }),
      drawn('drw_x', 'excalidraw', content, { 'file-used': used, 'file-removed': removed }),
      ...withPage('cpt_a', [block('drawing', { drawingId: 'drw_x' })]),
    ]);
    await share('cpt_a');
    const text = await (await visit('/cpt_a/drw_x')).text();
    const answer = JSON.parse(text) as PublicDrawing;
    expect(answer.content.files).toEqual({ 'file-used': used });
    const shown = (answer.content.scene as unknown as { elements: { type: string }[] }).elements;
    expect(shown.map(({ type }) => type)).toEqual([
      'rectangle',
      'text',
      'rectangle',
      'text',
      'image',
      'text',
    ]);
    expect(shown[5]).toMatchObject({ text: 'see …', originalText: 'see …' });
    expect(shown[0]).toMatchObject({ link: null, customData: { note: 'Hi' } });
    expect(text).not.toMatch(/secret|haostudy|versionNonce|updated"|locked|cpt_b/i);

    expect(await statusOf(`/cpt_a/drw_x/${used}`)).toBe(200);
    expect(await statusOf(`/cpt_a/drw_x/${removed}`)).toBe(404);
    expect(await statusOf(`/cpt_a/${used}`)).toBe(404);
    await share('cpt_b');
    expect((await readDrawing('/cpt_a/drw_x')).content.scene).toMatchObject({
      elements: [{ link: '/concepts/cpt_b' }, {}, { link: null }, {}, {}, {}],
    });
  });

  it('has no drawing of a kind about which nobody has decided', async () => {
    const formats = ['hologram', 'constructor'];
    await program.store([
      ...formats.map((format) => drawn(`drw_${format}`, format, { secret: SECRETS.conflict })),
      ...withPage(
        'cpt_a',
        formats.map((format) => block('drawing', { drawingId: `drw_${format}` })),
      ),
    ]);
    await share('cpt_a');
    for (const format of formats) expect(await statusOf(`/cpt_a/drw_${format}`)).toBe(404);
  });
});

describe('files and drawings', () => {
  it('can be had only as long as the page that is saved shows them', async () => {
    const [shown, other] = [await upload('a.png', 'image/png', 'A'), await upload('b.png')];
    const sheet = await upload('sheet.csv', 'text/csv');
    const graph = { nodes: [], arrows: [], frames: [], hiddenLineIds: [] };
    const page = [
      block('image', { url: attachmentUrl(shown) }),
      block('file', { url: attachmentUrl(sheet), name: 'sheet.csv' }),
      block('drawing', { drawingId: 'drw_a' }),
    ];
    await program.store([
      drawn('drw_a', GRAPH_FORMAT, graph),
      drawn('drw_b', GRAPH_FORMAT, graph),
      ...withPage('cpt_a', page),
      ...withPage('cpt_b', [
        block('image', { url: attachmentUrl(other) }),
        block('drawing', { drawingId: 'drw_b' }),
      ]),
    ]);
    await share('cpt_a');
    const image = await visit(`/cpt_a/${shown}`);
    expect(await image.text()).toBe('A');
    expect(Object.fromEntries(image.headers)).toMatchObject({
      'content-type': 'image/png',
      'content-disposition': 'inline',
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex, nofollow',
      'content-security-policy': expect.stringContaining('sandbox'),
    });
    const etag = image.headers.get('ETag')!;
    const again = () => visit(`/cpt_a/${shown}`, { headers: { 'If-None-Match': etag } });
    expect((await again()).status).toBe(304);
    const file = await visit(`/cpt_a/${sheet}`);
    expect(file.headers.get('Content-Disposition')).toBe('attachment');
    expect(file.headers.get('Content-Type')).toBe('application/octet-stream');
    expect(await statusOf('/cpt_a/drw_a')).toBe(200);

    const sha256 = JSON.parse(etag) as string;
    for (const path of [
      other,
      'drw_b',
      sha256,
      'doc_cpt_a',
      `drw_a/${shown}`,
      `${shown}/x`,
      'drw_a/x/y',
      '',
    ]) {
      expect(await statusOf(`/cpt_a/${path}`), path).toBe(404);
    }
    await program.store(withPage('cpt_a', [block('paragraph', {}, 'Nothing is shown any more')]));
    for (const path of [shown, sheet, 'drw_a']) {
      expect(await statusOf(`/cpt_a/${path}`), path).toBe(404);
    }
    // Also what a browser has kept is not confirmed any more.
    expect((await again()).status).toBe(404);
  });
});

it('a page may do nothing but show itself, and nobody keeps it', async () => {
  await program.store([concept('cpt_a')]);
  await share('cpt_a');
  for (const init of [{}, { headers: { Cookie: 'haostudy_session=x' } }]) {
    const { headers } = await visit('/cpt_a', init);
    expect(Object.fromEntries(headers)).toMatchObject({
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
      'cross-origin-opener-policy': 'same-origin',
      'content-security-policy': expect.stringMatching(
        /^default-src 'none'; script-src 'self';.*frame-ancestors 'none'$/,
      ),
    });
    expect(headers.has('Set-Cookie')).toBe(false);
  }
});

it('the door has the program of the page, and no other file of the app', async () => {
  const asked: string[] = [];
  const files = {
    fetch: async ({ url }: Request) => {
      asked.push(new URL(url).pathname);
      const isThere = url.endsWith('/assets/reader-1.js');
      return new Response(isThere ? '1' : READER, {
        headers: { 'Content-Type': isThere ? 'text/javascript' : 'text/html' },
      });
    },
  } as unknown as Fetcher;
  const ask = async (path: string) =>
    (await sendPublic(new Request(`http://render.localhost${path}`), { ...env, ASSETS: files }))
      .status;
  expect(await ask('/assets/reader-1.js')).toBe(200);
  expect(await ask('/assets/none.js')).toBe(404);
  for (const path of [
    '/index',
    '/render',
    '/reader',
    '/favicon.svg',
    '/assets/',
    '/assets/../index',
    '/assets/%2e%2e/index',
  ]) {
    expect(await ask(path), path).toBe(404);
  }
  expect(asked).toEqual(['/assets/reader-1.js', '/assets/none.js']);
});

it('the database of a workspace is the one that the concept is in', () => {
  // `sendConcept` asks with the statements of the app, which know only one workspace.
  const spaces: readonly Space[] = ['tech', 'life'];
  expect(spaces.map((space) => inSpace(env, space).DB === env.DB)).toEqual([true, false]);
});
