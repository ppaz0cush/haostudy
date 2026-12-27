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
      description: 'My words',
      document: { markdown: 'My text' },
    });
    const { concepts } = await save(
      { title: 'Bộ nhớ đệm 🎉', description: 'Giữ dữ liệu gần.', markdown: LONG },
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
    expect(long!.url).toBe(`http://localhost/concepts/${long!.id}`);
    expect((await markdownOf(long!.id))?.trim()).toBe(LONG.trim());
    expect((await markdownOf(code!.id))?.trim()).toBe(CODE);
    expect(await markdownOf(empty!.id)).toBeUndefined();
    expect(await markdownOf(old)).toBe('My text\n');
    expect(await program.ask('GET', `/concepts/${old}`)).toMatchObject({
      version: changed!.version,
      description: 'My words',
      priority: 'high',
    });
  });

  it('are all refused when one is wrong, and the answer says which one and why', async () => {
    const id = await program.create('/concepts', { title: 'Mine' });
    const wrong: [object, string][] = [
      [{ id: 'cpt_nobody', title: 'x' }, 'concepts.1: There is no concept "cpt_nobody"'],
      [{ title: 'x', topicIds: ['top_no'] }, 'concepts.1.topicIds: there is no topic "top_no"'],
      [{ description: 'x' }, 'concepts.1.title'],
      [{ title: ' ' }, 'concepts.1.title'],
      [{ id, markdown: 'x' }, 'concepts.1.markdown: only for a new one'],
      [{ title: 'x', archived: true }, 'concepts.1.archived: only for one that exists'],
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

it('says that something with the same title exists already, and creates it all the same', async () => {
  const lock = await program.create('/concepts', { title: 'Ổ khoá' });
  await program.ask('PATCH', `/concepts/${lock}`, { archived: true });
  await program.create('/concepts', { title: 'Ổ khoa' });
  interface Answer {
    concepts: Saved[];
    notes?: string[];
  }
  const save = (...titles: string[]) =>
    ai.use<Answer>('save_concepts', { concepts: titles.map((title) => ({ title })) });
  const { concepts, notes } = await save('ổ  KHOÁ', 'Cache 🎉', 'cache 🎉', 'Other');
  expect(concepts).toHaveLength(4);
  expect(notes).toEqual([
    expect.stringMatching(/There are 2 with the title "ổ {2}KHOÁ" now/),
    expect.stringContaining(`${concepts[1]!.id}, ${concepts[2]!.id}`),
  ]);
  expect(notes![0]).toContain(`${lock} (archived)`);
  expect((await save('New')).notes).toBeUndefined();

  const topicId = await program.create('/topics', { name: 'Java' });
  const topic = await ai.use<{ notes?: string[] }>('save_topic', { name: 'JAVA', color: 'teal' });
  expect(topic.notes).toEqual([expect.stringContaining(topicId)]);
  const questionId = await program.create('/questions', { title: 'Why?' });
  const question = await ai.use<{ notes?: string[] }>('save_questions', {
    questions: [{ title: 'why?' }],
  });
  expect(question.notes).toEqual([expect.stringContaining(questionId)]);
});

it('questions come with an answer and what they are about', async () => {
  const conceptId = await program.create('/concepts', { title: 'Redis' });
  const { questions } = await ai.use<{ questions: Saved[] }>('save_questions', {
    questions: [
      { title: 'Redis nhanh vì sao?', conceptIds: [conceptId], answer: CODE },
      { title: 'And when not?', note: 'Think of memory' },
    ],
  });
  const [first, second] = questions;
  expect(first!.url).toBe(`http://localhost/questions/${first!.id}`);
  expect((await markdownOf(first!.id))?.trim()).toBe(CODE);
  expect(await program.ask('GET', `/questions/${first!.id}`)).toMatchObject({
    conceptIds: [conceptId],
    reviewCount: 0,
  });
  const again = await ai.use('save_questions', {
    questions: [{ id: second!.id, version: second!.version, note: '', archived: true }],
  });
  expect(again.error).toBeUndefined();
  expect(await program.ask('GET', `/questions/${second!.id}`)).toMatchObject({
    title: 'And when not?',
    note: '',
    archivedAt: expect.any(String),
  });
  const wrong = await ai.use('save_questions', { questions: [{ id: first!.id, answer: 'x' }] });
  expect(wrong.error).toContain('questions.0.answer: only for a new one');
});

it('connections are created and changed, and one that exists is not created twice', async () => {
  const [a, b] = [
    await program.create('/concepts', { title: 'A' }),
    await program.create('/concepts', { title: 'B' }),
  ];
  const { id: kindId } = await ai.use<{ id: string }>('save_connection_kind', {
    name: 'causes',
    inverseName: 'is caused by',
    directed: true,
  });
  const save = (...connections: object[]) =>
    ai.use<{ connections: (Saved & { reads: string })[] }>('save_connections', { connections });
  const { connections } = await save(
    { sourceId: a, targetId: b, kindId },
    { sourceId: b, targetId: a, label: 'needs' },
    { sourceId: a, targetId: b, kindId },
  );
  expect(connections.map(({ reads, isNew }) => ({ reads, isNew }))).toEqual([
    { reads: 'A causes B', isNew: true },
    { reads: 'B needs A', isNew: true },
    { reads: 'A causes B', isNew: true },
  ]);
  expect(await total('/connections')).toBe(2);
  expect((await save({ sourceId: a, targetId: b, kindId })).connections[0]!.isNew).toBe(false);

  const changed = await save({ id: connections[1]!.id, kindId, label: '' });
  expect(changed.connections[0]!.reads).toBe('B causes A');
  const wrong = await save({ sourceId: a, targetId: a }, { sourceId: a, targetId: 'cpt_no' });
  expect(wrong.error).toContain(
    'connections.0.targetId: a concept cannot be connected with itself',
  );
});

it('topics, subpages and kinds of connections are created and changed', async () => {
  const topic = await ai.use<Saved>('save_topic', { name: 'Hệ thống', color: 'teal' });
  const java = await ai.use<Saved>('save_subpage', { name: 'Java', of: 'concepts' });
  const inner = await ai.use('save_subpage', { name: 'Luồng', of: 'concepts', parentId: java.id });
  expect(topic.error ?? java.error ?? inner.error).toBeUndefined();
  expect(java).toMatchObject({ url: `http://localhost/knowledge/pages/${java.id}` });
  const moved = await ai.use('save_subpage', { id: java.id, of: 'boards' });
  expect(moved.error).toContain('of: only for a new one');
  const renamed = await ai.use<Saved>('save_topic', { id: topic.id, name: 'Systems 🖥️' });
  expect(renamed).toMatchObject({ id: topic.id });
  expect(await program.ask('GET', `/topics/${topic.id}`)).toMatchObject({
    name: 'Systems 🖥️',
    color: 'teal',
  });
});

it('practice is recorded as it happens now', async () => {
  const id = await program.create('/questions', { title: 'What is a lock?' });
  const answer = await ai.use('record_practice', { answers: [{ questionId: id, confidence: 2 }] });
  expect(answer).toMatchObject({ recorded: [{ questionId: id, confidence: 2 }] });
  // It would allow the AI to replace a note that it has not read.
  expect(JSON.stringify(answer)).not.toContain('"version"');
  expect(await program.ask('GET', `/questions/${id}`)).toMatchObject({
    confidence: 2,
    reviewCount: 1,
  });
  const wrong = await ai.use('record_practice', {
    answers: [
      { questionId: id, confidence: 5 },
      { questionId: 'qst_no', confidence: 5 },
    ],
  });
  expect(wrong.error).toContain('answers.1: There is no question "qst_no"');
  expect(await program.ask('GET', `/questions/${id}`)).toMatchObject({ reviewCount: 1 });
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
