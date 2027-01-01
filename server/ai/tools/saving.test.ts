import { beforeEach, describe, expect, it } from 'vitest';
import type { ConceptAnswer } from '../../concepts/schema';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

interface Saved {
  id: string;
  version: string;
  isNew: boolean;
  title: string;
  url: string;
}

const LONG = `# Dài\n\n${'Một đoạn văn rất dài với 🎉. '.repeat(900)}`;
const CODE = '```sql\nSELECT * FROM "tủ lạnh" WHERE a < 1 && b > 2;\n```';

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
});

const total = async (path: string) => (await program.ask<{ total: number }>('GET', path)).total;
const markdownOf = async (id: string) =>
  (await program.ask<{ markdown?: string }>('GET', `/documents/${id}?format=markdown`)).markdown;

describe('concepts', () => {
  const save = (...concepts: object[]) =>
    ai.use<{ concepts: Saved[] }>('save_concepts', { concepts });

  it('are created with their texts and changed in one step', async () => {
    const { id: old, version } = await program.ask<ConceptAnswer>('POST', '/concepts', {
      title: 'Old',
      document: { markdown: 'My text' },
    });
    const { concepts } = await save(
      { title: 'Bộ nhớ đệm 🎉', markdown: LONG },
      { id: old, version, title: 'New name', priority: 'high' },
      { title: 'With code', markdown: CODE },
      { title: 'Without text', markdown: '  \n' },
    );
    expect(await ai.steps()).toBe(1);
    expect(concepts.map(({ title, isNew }) => ({ title, isNew }))).toEqual([
      { title: 'Bộ nhớ đệm 🎉', isNew: true },
      { title: 'New name', isNew: false },
      { title: 'With code', isNew: true },
      { title: 'Without text', isNew: true },
    ]);
    const [long, changed, code, empty] = concepts;
    expect(long!.url).toBe(`http://localhost/tech/concepts/${long!.id}`);
    expect((await markdownOf(long!.id))?.trim()).toBe(LONG.trim());
    expect((await markdownOf(code!.id))?.trim()).toBe(CODE);
    expect(await markdownOf(empty!.id)).toBeUndefined();
    expect(await markdownOf(old)).toBe('My text\n');
    expect(await program.ask('GET', `/concepts/${old}`)).toMatchObject({
      version: changed!.version,
      priority: 'high',
    });
  });

  it('are all refused when one is wrong, and the answer says which one and why', async () => {
    const id = await program.create('/concepts', { title: 'Mine' });
    const wrong: [object, string][] = [
      [{ id: 'cpt_nobody', title: 'x' }, 'concepts.1: There is no concept "cpt_nobody"'],
      [{ title: 'x', topicIds: ['top_no'] }, 'concepts.1.topicIds: there is no topic "top_no"'],
      [{ topicIds: [] }, 'concepts.1.title'],
      [{ title: 'x', status: 'done' }, 'concepts.1.status'],
      [{ id, missed: 'x' }, 'concepts.1: missed can overwrite'],
      [{ title: ' ' }, 'concepts.1.title'],
      [{ id, markdown: 'x' }, 'concepts.1.markdown: only for a new one'],
      [{ title: 'x', type: 'poem' }, 'concepts.1.type: there is no type "poem"'],
      [{ id, name: 'x' }, 'name'],
    ];
    const twice = await save({ id, title: 'A' }, { title: 'New' }, { id, title: 'B' });
    expect(twice.error).toContain(`concepts.2.id: "${id}" is there twice`);
    for (const [concept, message] of wrong) {
      expect((await save({ title: 'Right' }, concept)).error).toContain(message);
    }
    expect((await save(...Array.from({ length: 51 }, () => ({ title: 'x' })))).error).toContain(
      '50',
    );
    expect((await save({ title: 'x', markdown: LONG }, { title: LONG })).error).toContain('30000');
    expect(await total('/concepts')).toBe(1);
    expect(await ai.steps()).toBe(0);
  });

  it('are refused when the user has changed one since it was read', async () => {
    const { version, id } = await program.ask<ConceptAnswer>('POST', '/concepts', {
      title: 'Mine',
    });
    await program.ask('PATCH', `/concepts/${id}`, { title: 'Mine, better' });
    const { error } = await save({ title: 'Other' }, { id, version, title: 'Worse' });
    expect(error).toMatch(/concepts\.1: .*changed/);
    expect(await total('/concepts')).toBe(1);
    expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject({ title: 'Mine, better' });
  });
});

it('refuses a name that another concept has, also twice in one call, and only tells it of topics', async () => {
  const lock = await program.create('/concepts', { title: 'Ổ khoá' });
  const refused = async (...concepts: object[]) =>
    (await ai.use<{ error: string }>('save_concepts', { concepts })).error;
  expect(await refused({ title: 'Other' }, { title: 'ổ  KHOÁ' })).toContain(
    `concepts.1.title: "Ổ khoá" exists already, "${lock}"`,
  );
  expect(await refused({ title: 'Cache 🎉' }, { title: 'cache 🎉' })).toContain(
    'concepts.1.title: "cache 🎉" is there twice',
  );
  const { concepts } = await ai.use<{ concepts: Saved[] }>('save_concepts', {
    concepts: [{ title: 'Ổ khoa' }, { title: 'Cache 🎉' }],
  });
  expect(concepts).toHaveLength(2);
  expect(await refused({ id: concepts[0]!.id, title: 'ổ khoá' })).toContain(lock);

  const topicId = await program.create('/topics', { name: 'Java' });
  const topic = await ai.use<{ notes?: string[] }>('save_topic', { name: 'JAVA', color: 'teal' });
  expect(topic.notes).toEqual([expect.stringContaining(topicId)]);
});

it('a question is a concept of this type, and its page is the answer', async () => {
  const { concepts } = await ai.use<{ concepts: Saved[] }>('save_concepts', {
    concepts: [{ title: 'Redis nhanh vì sao?', type: 'question', markdown: CODE }],
  });
  const { id } = concepts[0]!;
  expect((await markdownOf(id))?.trim()).toBe(CODE);
  expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject({
    type: 'question',
    status: 'new',
    practiceCount: 0,
  });
});

it('the status and what he has missed are written when he asks for it, in Tech', async () => {
  const save = (given: object) =>
    ai.use<{ concepts: Saved[] }>('save_concepts', { concepts: [given] });
  const [made] = (await save({ title: 'Khoá', status: 'learning', missed: 'ai xoá?' })).concepts;
  const { id, version } = made!;
  const answer = await save({ id, version, status: 'solid', missed: 'ai xoá?\nTTL ⏳' });
  const now = { status: 'solid', missed: 'ai xoá?\nTTL ⏳' };
  expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject(now);
  await ai.use('undo_ai_job', { job: answer.job });
  expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject({ error: {} });

  await program.startLife();
  const inLife = { workspace: 'life', concepts: [{ title: 'Thuế', missed: 'x' }] };
  expect((await ai.use('save_concepts', inLife)).error).toContain('concepts.0.missed: Life has no');
});

it('what structures the concepts is created and changed', async () => {
  const topic = await ai.use<Saved>('save_topic', { name: 'Hệ thống', color: 'teal' });
  const below = await ai.use<Saved>('save_topic', { name: 'Redis', parentId: topic.id });
  const field = await ai.use<Saved & { choices: Saved[] }>('save_field', {
    name: 'Mức độ',
    holds: 'choices',
    choices: [{ name: 'khó' }],
  });
  const folder = await ai.use<Saved>('save_folder', { name: 'Thư mục 🗂️' });
  const view = await ai.use<Saved>('save_table_view', {
    folderId: folder.id,
    name: 'Khó',
    topicIds: [topic.id],
    where: [{ field: 'Mức độ', operator: 'any', value: ['khó'] }],
    newFields: [{ field: 'Mức độ', value: ['khó'] }],
    newStatus: 'editing',
  });
  expect(view).toMatchObject({ newConcepts: { status: 'editing' } });
  for (const { error } of [topic, below, field, folder, view]) expect(error).toBeUndefined();
  expect(view.url).toBe(`http://localhost/tech/folders/${folder.id}?view=${view.id}`);

  const moved = await ai.use('save_field', { id: field.id, holds: 'text' });
  expect(moved.error).toContain('holds: only for a new one');
  const more = await ai.use<{ choices: { name: string }[] }>('save_field', {
    id: field.id,
    choices: [{ name: 'dễ' }],
  });
  expect(more.choices.map(({ name }) => name)).toEqual(['khó', 'dễ']);
  const renamed = await ai.use<Saved>('save_topic', { id: topic.id, name: 'Systems 🖥️' });
  expect(renamed).toMatchObject({ id: topic.id });
  expect(await program.ask('GET', `/topics/${topic.id}`)).toMatchObject({
    name: 'Systems 🖥️',
    color: 'teal',
  });
});

it('practice is recorded as it happens now', async () => {
  const id = await program.create('/concepts', { title: 'What is a lock?', type: 'question' });
  const answer = await ai.use('record_practice', { results: [{ conceptId: id, rating: 'no' }] });
  expect(answer).toMatchObject({ recorded: [{ conceptId: id, rating: 'no' }] });
  const practiced = { result: 'no', practiceCount: 1 };
  expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject(practiced);
  const wrong = await ai.use('record_practice', {
    results: [
      { conceptId: id, rating: 'good' },
      { conceptId: 'cpt_no', rating: 'good' },
    ],
  });
  expect(wrong.error).toContain('results.1: There is no concept "cpt_no"');
  expect(await program.ask('GET', `/concepts/${id}`)).toMatchObject(practiced);
});

it('a small file can be uploaded, and shown in a text', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>Bộ nhớ 🎉</text></svg>';
  const file = await ai.use<{ id: string; size: number; markdown: string }>('upload_file', {
    name: 'bộ [nhớ].svg',
    mimeType: 'image/svg+xml',
    text: svg,
  });
  expect(file).toMatchObject({
    size: new TextEncoder().encode(svg).length,
    markdown: `![bộ nhớ.svg](attachment:${file.id})`,
  });
  const png = await ai.use<{ size: number }>('upload_file', {
    name: 'a.png',
    mimeType: 'image/png',
    base64: btoa('\x89PNG\xff\x00'),
  });
  expect(png.size).toBe(6);
  const { concepts } = await ai.use<{ concepts: Saved[] }>('save_concepts', {
    concepts: [{ title: 'Picture', markdown: file.markdown }],
  });
  expect(await markdownOf(concepts[0]!.id)).toContain(`(attachment:${file.id})`);

  const wrong = { name: 'a.png', mimeType: 'image/png' };
  expect((await ai.use('upload_file', wrong)).error).toContain('either `text` or `base64`');
  const address = { ...wrong, base64: 'data:image/png;base64,AAAA' };
  expect((await ai.use('upload_file', address)).error).toContain('is not valid');
});

it('an AI that may only read is refused by every tool that changes something', async () => {
  const reader = await startWriter('read');
  const { tools } = await reader.client.listTools();
  const writing = tools.filter(({ annotations }) => !annotations?.readOnlyHint);
  for (const { name } of writing) {
    expect((await reader.use(name, {})).error, name).toMatch(/only read/);
  }
  expect(await reader.steps()).toBe(0);
});
