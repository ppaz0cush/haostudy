import { beforeEach, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import { startProgram, type Program } from '../testing/program';
import { text } from '../testing/records';
import type { TemplateAnswer } from './schema';

const T = '2026-01-02T03:04:05.678Z';
const template = (id: string, order: number, documentId: string | null): RecordChange => ({
  table: 'templates',
  id,
  value: { id, name: id, documentId, order, createdAt: T, updatedAt: T },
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
