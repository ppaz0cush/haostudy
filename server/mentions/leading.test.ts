import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import type { RecordChange } from '@/contract';
import type { Leading } from '@/domain';
import { TEXT_FIELDS } from '../history/deleted';
import { startProgram, type Program } from '../testing/program';
import { attempt, board, concept, drawing, question, text } from '../testing/records';
import { OWNERS, parseLeading, prepareLeading } from './leading';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const linking = (id: string, ...hrefs: string[]) => {
  const record = text(id, 'See');
  const content = hrefs.map((href) => ({ type: 'link', href, content: [] }));
  const blocks = [{ id: 'b', type: 'paragraph', props: {}, content, children: [] }];
  return { ...record, value: { ...record.value, blocks: JSON.stringify(blocks) } } as RecordChange;
};
const shape = (href: string) => JSON.stringify({ scene: { elements: [{ link: href }] } });

/** For example: answer qst_1 → cpt_a, cpt_b */
const find = async (...conceptIds: string[]) => {
  const result = await prepareLeading(env.DB, program.workspaceId, conceptIds).all();
  return parseLeading(result)
    .map(({ type, id, conceptIds: found }) => `${type} ${id} → ${found.toSorted().join(', ')}`)
    .toSorted();
};

it('finds the links in every kind of text', async () => {
  const template = await program.create('/templates', { name: 'Design' });
  await program.ask('PUT', `/documents/${template}`, { markdown: '[A](/concepts/cpt_a)' });
  await program.store([
    concept('cpt_a', { documentId: 'doc_a' }),
    concept('cpt_b'),
    linking('doc_a', '/concepts/cpt_b', '/concepts/cpt_unknown', '/questions/qst_1'),
    question('qst_1', { answerDocumentId: 'doc_1' }),
    linking('doc_1', '/concepts/cpt_a', '/concepts/cpt_b#blk_1', '/concepts/cpt_a'),
    attempt('atm_1', { questionId: 'qst_1', documentId: 'doc_try' }),
    linking('doc_try', 'https://study.example/main/concepts/cpt_a?panel=concept%3Acpt_b'),
  ]);
  expect(await find('cpt_a', 'cpt_b')).toEqual([
    'answer qst_1 → cpt_a, cpt_b',
    'attempt atm_1 → cpt_a, cpt_b',
    `template ${template} → cpt_a`,
    'text cpt_a → cpt_b',
  ]);
  expect(await find('cpt_b')).toHaveLength(3);
  expect(await find('cpt_')).toEqual([]);
  expect(await find()).toEqual([]);
});

it('finds the shapes of boards, of drawings in texts, and of versions that nobody has chosen yet', async () => {
  const conflict = drawing('drw_conflict');
  await program.store([
    ...['cpt_a', 'cpt_b', 'cpt_c'].map((id) => concept(id)),
    drawing('drw_board', shape('/concepts/cpt_a')),
    { ...board('brd_1'), value: { ...board('brd_1').value, drawingIds: ['drw_board'] } } as never,
    drawing('drw_text', shape('/concepts/cpt_b')),
    {
      ...conflict,
      value: { ...conflict.value, conflicts: `[${shape('/concepts/cpt_c')}]` },
    } as never,
    concept('cpt_text', { documentId: 'doc_1' }),
    text('doc_1', 'Two drawings', ['drw_text', 'drw_conflict']),
    drawing('drw_nobody', shape('/concepts/cpt_a')),
  ]);
  expect(await find('cpt_a', 'cpt_b', 'cpt_c')).toEqual([
    'board brd_1 → cpt_a',
    'text cpt_text → cpt_b',
    'text cpt_text → cpt_c',
  ]);
});

it('takes no longer id for a shorter one, and copes with whatever a text says', async () => {
  const words = 'cpt_ "cpt_a\\" \\cpt_ab\n\u0001 “Đọc” 🗃️ ["cpt_a-b","'.repeat(3);
  await program.store([
    concept('cpt_a'),
    concept('cpt_ab', { documentId: 'doc_1' }),
    text('doc_1', words),
  ]);
  expect(await find('cpt_a')).toEqual(['text cpt_ab → cpt_a']);
  expect(await find('cpt_b', 'cpt_a-')).toEqual([]);
  expect(await find('cpt_ab', 'cpt_a-b')).toEqual(['text cpt_ab → cpt_a-b, cpt_ab']);
});

it('leaves out what is in the trash, and the other workspace', async () => {
  const draft = await program.startDraft();
  const linkingTo = (id: string) => ({ markdown: `[It](/concepts/${id})` });
  const id = await program.create('/concepts', { title: 'Queue' });
  const other = await program.create('/concepts', { title: 'Uses it', document: linkingTo(id) });
  await draft.create('/concepts', { title: 'In Draft', document: linkingTo(id) });
  expect(await find(id)).toEqual([`text ${other} → ${id}`]);
  await program.ask('DELETE', `/concepts/${other}`);
  expect(await find(id)).toEqual([]);
});

it('knows what every text belongs to', () => {
  expect(TEXT_FIELDS.map(({ name }) => name).filter((name) => !OWNERS[name])).toEqual([]);
});

it('is answered to the app', async () => {
  const id = await program.create('/concepts', { title: 'Queue' });
  const document = { markdown: `[It](/concepts/${id})` };
  const other = await program.create('/concepts', { title: 'Uses it', document });
  const path = `/workspaces/${program.workspaceId}/links`;
  const { links } = await program.ask<{ links: Leading[] }>('POST', path, { conceptIds: [id] });
  expect(links).toEqual([{ type: 'text', id: other, conceptIds: [id] }]);
});
