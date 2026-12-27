import { beforeEach, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

interface Saved {
  id: string;
  version?: string;
}
interface Versions {
  version: string;
  textVersion: string;
}

let program: Program;
let ai: Writer;
let reader: Awaited<ReturnType<typeof startAi>>;
let topicId: string;
let id: string;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  reader = await startAi();
  topicId = await program.create('/topics', { name: 'Chủ đề', description: 'x'.repeat(301) });
  id = await program.create('/concepts', {
    title: 'Khoá',
    description: 'Lời của tôi',
    topicIds: [topicId],
    document: { markdown: 'Một\n\nHai' },
  });
});

const save = async (concept: object) => {
  const { concepts, error } = await ai.use<{ concepts: Saved[] }>('save_concepts', {
    concepts: [{ id, ...concept }],
  });
  return { ...concepts?.[0], error };
};
const edit = (changes: object[], version?: string) =>
  ai.use<Saved & { written: { blocks: Saved[] } }>('edit_text', { id, version, changes });
const fetched = async (of = id): Promise<Versions> =>
  (await reader.ask('fetch', { id: of })).metadata;
const stored = () => program.ask('GET', `/concepts/${id}`);

it('nothing that the user has written is replaced by an AI that has not read it', async () => {
  const connected = await program.create('/concepts', { title: 'Khác' });
  const board = await ai.use<Saved>('save_board', { name: 'Bảng', nodes: [{ conceptId: id }] });
  const questionId = await program.create('/questions', { title: 'Vì sao?', note: 'Nhớ kỹ' });
  const before = await stored();
  const blind: [string, object][] = [
    ['save_concepts', { concepts: [{ id, description: 'New' }] }],
    ['save_concepts', { concepts: [{ id, title: 'New', topicIds: [] }] }],
    ['save_concepts', { concepts: [{ id, references: [] }] }],
    ['save_questions', { questions: [{ id: questionId, note: '' }] }],
    ['save_topic', { id: topicId, fundamentalConceptIds: [connected] }],
    ['save_board', { id: board.id, hiddenConnectionIds: [] }],
    ['edit_text', { id, changes: [{ action: 'replace_everything', markdown: 'New' }] }],
  ];
  for (const [tool, input] of blind) {
    const { error } = await ai.use(tool, input);
    expect(error, tool).toContain('`version`');
    expect(error, tool).toMatch(/(fetch|read_text) says it/);
    // The refusal does not have it, because then nobody would read.
    expect(error, tool).not.toMatch(/\d-[0-9a-f]{8}/);
  }
  expect(await stored()).toEqual(before);

  // Only the title of a concept is needed to know that it is the right one.
  expect((await save({ title: 'Khoá phân tán', priority: 'high' })).error).toBeUndefined();
  const added = { id: board.id, nodes: [{ conceptId: connected }], removeConceptIds: [id] };
  expect((await ai.use('save_board', added)).error).toBeUndefined();
});

it('every answer that shows it has the version, unless something of it was cut off', async () => {
  const { version, textVersion } = await fetched();
  const { items } = await reader.ask('list_records', { kind: 'concepts' });
  expect(items[0].version).toBe(version);
  expect((await reader.ask('read_text', { id })).version).toBe(textVersion);

  const ofTopic = async () => (await reader.ask('get_overview')).topics[0].version;
  expect(await ofTopic()).toBeUndefined();
  const topic = await fetched(topicId);
  await ai.use('save_topic', { id: topicId, version: topic.version, description: 'Ngắn' });
  expect(await ofTopic()).toBe((await fetched(topicId)).version);
});

it('several changes in a row need no reading in between', async () => {
  const { version, textVersion } = await fetched();
  const first = await save({ version, description: 'Lời của tôi. Thêm một câu.' });
  const second = await save({ version: first.version, topicIds: [] });
  expect(second.error).toBeUndefined();
  expect(second.version).toBe((await fetched()).version);

  const everything = { action: 'replace_everything', markdown: 'Một\n\nHai rưỡi 🎉' };
  const text = await edit([everything], textVersion);
  const block = text.written.blocks[0]!.id;
  const next = await edit([{ action: 'remove', blockId: block }], text.version);
  expect(next.error).toBeUndefined();

  const created = await ai.use<{ concepts: Saved[] }>('save_concepts', {
    concepts: [{ title: 'New', markdown: 'Text' }],
  });
  const own = created.concepts[0]!;
  const input = { id: own.id, version: own.version, changes: [everything] };
  expect((await ai.use('edit_text', input)).error).toBeUndefined();
});

it('a change without the version does not get the next one, which would allow the rest', async () => {
  expect(await save({ title: 'Khoá phân tán' })).not.toHaveProperty('version');
  const added = await edit([{ action: 'add_at_end', markdown: 'Ba' }]);
  expect(added).not.toHaveProperty('version');
  const removal = [{ action: 'remove', blockId: added.written.blocks[0]!.id }];
  expect((await edit(removal)).error).toContain('read_text');
});

it('an old version, and the one of something else, change nothing', async () => {
  const { version, textVersion } = await fetched();
  await program.ask('PATCH', `/concepts/${id}`, { description: 'Vừa sửa' });
  const before = await stored();
  const late = await save({ version, description: 'New' });
  expect(late.error).toContain('changed since you have read it');
  const { version: ofConcept } = await fetched();
  const wrong = await edit([{ action: 'replace_everything', markdown: 'x' }], ofConcept);
  expect(wrong.error).toContain('version of something else');
  expect(wrong.error).not.toContain(textVersion);
  expect(await stored()).toEqual(before);
});
