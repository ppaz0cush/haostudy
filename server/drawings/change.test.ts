import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import type { DrawingContent } from '@/domain';
import { startProgram, type Program } from '../testing/program';
import { attempt, drawing, text } from '../testing/records';
import type { DrawingAdded, DrawingAnswer, ElementsAnswer } from './schema';

interface Part {
  id: string;
  markdown: string;
}

const READ_WITH_CACHE = [
  { id: 'app', kind: 'box', words: 'Dịch vụ đọc 🚀' },
  { id: 'cache', kind: 'box', words: 'Redis', color: 'red' },
  { id: 'get', kind: 'arrow', from: 'app', to: 'cache', words: 'GET user:42' },
];

const FILE = 'a'.repeat(64);

let program: Program;
let concept: string;
beforeEach(async () => {
  program = await startProgram();
  concept = await program.create('/concepts', {
    title: 'Cache-aside',
    document: { markdown: 'First\n\nLast' },
  });
});

const draw = (more: object = {}) =>
  program.ask<DrawingAdded>('POST', '/drawings', {
    into: concept,
    elements: READ_WITH_CACHE,
    ...more,
  });
const partsOf = async (id: string) =>
  (await program.ask<{ parts: Part[] }>('GET', `/documents/${id}?format=parts`)).parts;
const contentOf = async (id: string) =>
  (await program.send('GET', `/drawings/${id}/content`)).text();
const count = (table: string) =>
  env.DB.prepare(`SELECT count(*) AS count FROM ${table}`).first<number>('count');

/** As the app stores a picture that it has made. */
const picture = async (id: string): Promise<RecordChange[]> => {
  const content = await contentOf(id);
  const at = '2026-01-02T03:04:05.678Z';
  const { plainText } = JSON.parse(content) as DrawingContent;
  const preview = { attachmentId: 'att_1', width: 640, height: 320, contentKey: 'k' };
  const file = {
    id: 'att_1',
    name: 'x.svg',
    mimeType: 'image/svg+xml',
    size: 1,
    sha256: FILE,
    createdAt: at,
  };
  return [
    { table: 'attachments', id: 'att_1', value: file },
    {
      table: 'drawings',
      id,
      value: { id, content, plainText, preview, conflicts: `[${content}]`, createdAt: at, updatedAt: at }, // prettier-ignore
    },
  ];
};

it('a drawing goes into a text in one step, where it was asked for', async () => {
  const [first] = await partsOf(concept);
  const drawn = await draw({ after: first!.id, caption: 'Đọc qua "cache"' });
  expect(drawn).toMatchObject({
    shownIn: { type: 'concept', id: concept, title: 'Cache-aside' },
    elements: [{ id: 'app' }, { id: 'cache' }, { id: 'get', from: 'app', to: 'cache' }],
  });
  expect(drawn.documentVersion).toBe(
    (await program.ask('GET', `/documents/${concept}`)).version as string,
  );
  await draw({ after: null });
  await draw();
  const shown = expect.stringContaining('](drawing:drw_');
  expect((await partsOf(concept)).map(({ markdown }) => markdown)).toEqual([
    shown,
    'First',
    `![Đọc qua "cache"](drawing:${drawn.id})`,
    'Last',
    shown,
  ]);
  expect(await program.ask<DrawingAnswer>('GET', `/drawings/${drawn.id}`)).toMatchObject({
    version: drawn.version,
    text: 'Dịch vụ đọc 🚀\nRedis\nGET user:42',
    picture: null,
    otherVersions: 0,
  });
});

it('a drawing is not there without a text that shows it', async () => {
  const question = await program.create('/questions', { title: 'Why?' });
  expect(await draw({ into: question })).toMatchObject({ shownIn: { type: 'question' } });
  expect(await draw({ into: 'nowhere' })).toMatchObject({ error: { code: 'not_found' } });
  expect(await draw({ after: 'nowhere' })).toMatchObject({ error: { code: 'not_found' } });
  expect(await count('drawings')).toBe(1);
});

it('a change takes the picture away in the same step, and keeps what waits for the user', async () => {
  const { id } = await draw();
  await env.DB.prepare('INSERT INTO files VALUES (?1, 1, ?2)').bind(FILE, '').run();
  await program.store(await picture(id));
  const before = await program.ask<DrawingAnswer>('GET', `/drawings/${id}`);
  expect(before.picture).not.toBeNull();

  const same = await program.ask('PATCH', `/drawings/${id}`, { elements: [{ id: 'cache', words: 'Redis' }] }); // prettier-ignore
  expect(same.version).toBe(before.version);
  const changed = await program.ask<ElementsAnswer>('PATCH', `/drawings/${id}`, {
    elements: [{ id: 'cache', words: 'Bộ nhớ đệm' }],
  });
  expect(changed.elements[1]).toMatchObject({ id: 'cache', words: 'Bộ nhớ đệm', color: 'red' });
  expect(await program.ask('GET', `/drawings/${id}`)).toMatchObject({
    version: changed.version,
    text: 'Dịch vụ đọc 🚀\nBộ nhớ đệm\nGET user:42',
    picture: null,
    otherVersions: 1,
  });
  expect(await count('attachments')).toBe(0);
  expect(await program.ask('GET', `/drawings/${id}/elements`)).toEqual(changed);
});

it('a change that is based on something old saves nothing', async () => {
  const { id, version } = await draw();
  await program.ask('PATCH', `/drawings/${id}`, { removeIds: ['get'] });
  const content = await contentOf(id);
  const change = { elements: [{ id: 'app', words: 'Late' }] };
  const response = await program.send('PATCH', `/drawings/${id}`, change, {
    'If-Match': `"${version}"`,
  });
  expect(response.status).toBe(412);
  expect(await contentOf(id)).toBe(content);
});

it('drawings of an attempt are only read, and huge ones too', async () => {
  const content = await contentOf((await draw()).id);
  await program.create('/questions', { title: 'Design it' });
  const question = (await program.ask<{ items: { id: string }[] }>('GET', '/questions')).items[0]!;
  const huge = JSON.stringify({ ...JSON.parse(content), plainText: 'x'.repeat(700_000) });
  await program.store([
    drawing('drw_past', content),
    drawing('drw_huge', huge),
    text('doc_past', '', ['drw_past']),
    attempt('atm_1', { questionId: question.id, documentId: 'doc_past' }),
  ]);
  const change = { elements: [{ id: 'app', words: 'Better' }] };
  expect(await program.ask('PATCH', '/drawings/drw_past', change)).toMatchObject({
    error: { code: 'forbidden' },
  });
  expect(await program.ask('PATCH', '/drawings/drw_huge', change)).toMatchObject({
    error: { code: 'too_large' },
  });
  expect(await draw({ into: 'atm_1' })).toMatchObject({ error: { code: 'forbidden' } });
  expect(
    (await program.ask<ElementsAnswer>('GET', '/drawings/drw_huge/elements')).elements,
  ).toHaveLength(3);
});

it('a drawing of a kind that this version does not know is never changed', async () => {
  const stored = JSON.stringify({
    format: 'hologram',
    formatVersion: 9,
    scene: { elements: [{ id: 'beam', type: 'light' }] },
    files: {},
    plainText: 'Từ tương lai 🛸',
  });
  await program.store([drawing('drw_later', stored)]);
  const refused = { error: { code: 'refused', message: expect.stringContaining('“hologram”') } };
  expect(await program.ask('GET', '/drawings/drw_later/elements')).toMatchObject(refused);
  for (const change of [{ removeIds: ['beam'] }, { elements: [{ id: 'a', kind: 'box' }] }]) {
    expect(await program.ask('PATCH', '/drawings/drw_later', change)).toMatchObject(refused);
  }
  expect(await contentOf('drw_later')).toBe(stored);
});
