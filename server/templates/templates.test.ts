import { beforeEach, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import { startAi } from '../testing/ai';
import { startProgram, type Program } from '../testing/program';
import { text, topic } from '../testing/records';
import type { TemplateAnswer } from './schema';

const T = '2026-01-02T03:04:05.678Z';
const template = (id: string, order: number, documentId: string | null): RecordChange => ({
  table: 'templates',
  id,
  value: { id, name: id, documentId, topicIds: [], order, createdAt: T, updatedAt: T },
});

let program: Program;
beforeEach(async () => {
  program = await startProgram();
  await program.store([
    template('tpl_empty', 2, null),
    template('tpl_design', 1, 'doc_design'),
    text('doc_design', 'Capacity estimate'),
  ]);
});

const list = async () =>
  (await program.ask<{ items: TemplateAnswer[] }>('GET', '/templates')).items;

it('templates come with their text, in the order of the user', async () => {
  expect(await list()).toMatchObject([
    { id: 'tpl_design', name: 'tpl_design', markdown: 'Capacity estimate\n' },
    { id: 'tpl_empty', markdown: '' },
  ]);
});

it('the text of a template says whose it is, and can be written like any other', async () => {
  expect(await program.ask('GET', '/documents/tpl_design')).toMatchObject({
    id: 'doc_design',
    owner: { type: 'template', id: 'tpl_design', title: 'tpl_design' },
  });
  await program.ask('POST', '/documents/tpl_empty/blocks', { markdown: '## Trade-offs' });
  expect(await list()).toMatchObject([{}, { id: 'tpl_empty', markdown: '## Trade-offs\n' }]);
});

it('templates are no knowledge: a search does not find them, and no number counts them', async () => {
  for (const query of ['Capacity', 'tpl_design'])
    expect(await program.ask('GET', `/search?query=${query}`)).toMatchObject({ total: 0 });
  const { counts } = await program.ask<{ counts: Record<string, number> }>('GET', '/overview');
  expect(Object.values(counts).every((count) => count === 0)).toBe(true);
});

const code = '## Sơ đồ 🧭\n\n```sql\nSELECT 1 < 2;\n```\n';

it('one can be created with its text, renamed, moved and deleted', async () => {
  const id = await program.create('/templates', { name: ' Sự cố 🔥 ', markdown: code });
  expect(await program.ask('GET', `/templates/${id}`)).toMatchObject({
    name: 'Sự cố 🔥',
    order: 3,
    markdown: code,
  });
  expect(
    await program.ask('PATCH', `/templates/${id}`, { name: 'Incident', order: 0 }),
  ).toMatchObject({ name: 'Incident', markdown: code });
  expect((await list()).map(({ name }) => name)).toEqual(['Incident', 'tpl_design', 'tpl_empty']);

  const { deleted } = await program.ask<{ deleted: object[] }>('DELETE', `/templates/${id}`);
  expect(deleted).toContainEqual({ type: 'template', id });
  expect(await program.ask('GET', `/templates/${id}`)).toMatchObject({
    error: { code: 'not_found' },
  });
});

it('says which topics a concept gets that is started with it, until such a topic is deleted', async () => {
  await program.store([topic('top_design'), topic('top_java')]);
  const id = await program.create('/templates', { name: 'Sự cố', topicIds: ['top_java'] });
  expect(await program.ask('GET', `/templates/${id}`)).toMatchObject({ topicIds: ['top_java'] });
  expect(await list()).toMatchObject([{ topicIds: [] }, {}, { topicIds: ['top_java'] }]);

  const topicIds = ['top_design', 'top_java'];
  expect(await program.ask('PATCH', `/templates/${id}`, { topicIds })).toMatchObject({
    name: 'Sự cố',
    topicIds,
  });
  await program.ask('PATCH', `/templates/${id}`, { name: 'Incident' });
  await program.ask('DELETE', '/topics/top_design');
  expect(await program.ask('GET', `/templates/${id}`)).toMatchObject({
    name: 'Incident',
    topicIds: ['top_java'],
  });
  for (const [method, path] of [
    ['POST', '/templates'],
    ['PATCH', `/templates/${id}`],
  ] as const)
    expect(await program.ask(method, path, { name: 'x', topicIds: ['top_design'] })).toMatchObject({
      error: { code: 'inconsistent', message: expect.stringContaining('topicIds: there is no') },
    });
});

it('one without words has no text, and one without a name is refused', async () => {
  const id = await program.create('/templates', { name: 'Empty', markdown: ' \n ' });
  expect(await program.ask('GET', `/templates/${id}`)).toMatchObject({ markdown: '' });
  expect((await program.ask('GET', `/documents/${id}`)).error).toBeDefined();
  for (const wrong of [{}, { name: '  ' }, { name: 'x', text: 'y' }])
    expect(await program.ask('POST', '/templates', wrong)).toMatchObject({
      error: { code: 'bad_request' },
    });
  expect(await program.ask('PATCH', `/templates/${id}`, { markdown: '## Another' })).toMatchObject({
    error: { code: 'bad_request' },
  });
});

it('an AI saves one, writes in it, and deletes it', async () => {
  const ai = await startAi('write');
  const job = 'Templates';
  const saved = await ai.ask('save_template', { job, name: 'Sự cố', markdown: code });
  expect(saved.url).toBe(`http://localhost/main/settings/templates/${saved.id}`);
  await ai.ask('save_template', { job, id: saved.id, version: saved.version, name: 'Incident' });
  await ai.ask('edit_text', {
    job,
    id: saved.id,
    changes: [{ action: 'add_at_end', markdown: '## Why' }],
  });
  expect(await program.ask('GET', `/templates/${saved.id}`)).toMatchObject({
    name: 'Incident',
    markdown: `${code}\n## Why\n`,
  });
  await expect(ai.ask('save_template', { job, id: saved.id, markdown: 'All new' })).rejects.toThrow(
    'markdown: only for a new one',
  );
  await expect(ai.ask('save_template', { job, markdown: 'No name' })).rejects.toThrow('name');
  await ai.ask('delete_records', { job, records: [{ type: 'template', id: saved.id }] });
  expect((await list()).map(({ id }) => id)).toEqual(['tpl_design', 'tpl_empty']);
});

it('"Undo all" takes back what an AI has created, renamed, rewritten and deleted', async () => {
  await program.store([topic('top_design'), topic('top_java')]);
  const topicIds = ['top_design', 'top_java'];
  await program.ask('PATCH', '/templates/tpl_design', { topicIds });
  await program.ask('PATCH', '/templates/tpl_empty', { topicIds });
  const before = await list();
  const ai = await startAi('write');
  const { job } = await ai.ask('save_template', { job: 'Templates', name: 'New', markdown: code });
  await ai.ask('save_template', {
    job,
    id: 'tpl_design',
    version: before[0]!.version,
    name: 'Thiết kế',
    topicIds: ['top_java'],
    order: 9,
  });
  await ai.ask('delete_records', { job, records: [{ type: 'topic', id: 'top_design' }] });
  await ai.ask('edit_text', {
    job,
    id: 'tpl_design',
    changes: [{ action: 'add_at_end', markdown: 'Rất dài 🚀' }],
  });
  await ai.ask('delete_records', { job, records: [{ type: 'template', id: 'tpl_empty' }] });
  expect(await ai.ask('undo_ai_job', { job })).toMatchObject({ stayCount: 0 });
  const contentOf = ({ id, name, topicIds: topics, order, markdown }: TemplateAnswer) => [
    id,
    name,
    topics,
    order,
    markdown,
  ];
  expect((await list()).map(contentOf)).toEqual(before.map(contentOf));
});
