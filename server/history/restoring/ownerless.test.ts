import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { startProgram, type Program } from '../../testing/program';
import { concept, drawing, text } from '../../testing/records';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const restore = (id: string) => program.ask('POST', `/ownerless/${id}/restore`);

it('a text goes back to what it was written for, or gets a concept', async () => {
  await program.store([
    text('doc_cpt_why', 'Câu trả lời 🙂'),
    concept('cpt_why', { title: 'Vì sao?' }),
    text('doc_cpt_1', 'Older'),
    text('doc_new', 'Newer'),
    concept('cpt_1', { documentId: 'doc_new' }),
  ]);
  expect(await restore('doc_cpt_why')).toEqual({
    type: 'concept',
    id: 'cpt_why',
    title: 'Vì sao?',
  });
  expect(await program.ask('GET', '/documents/cpt_why')).toMatchObject({
    id: 'doc_cpt_why',
    markdown: 'Câu trả lời 🙂\n',
  });

  const { id, title } = await restore('doc_cpt_1');
  expect(title).toBe('Restored text');
  expect(id).not.toBe('cpt_1');
  expect(await program.ask('GET', `/documents/${id as string}`)).toMatchObject({
    markdown: 'Older\n',
  });
  expect(await restore('doc_cpt_1')).toMatchObject({ error: { code: 'not_found' } });
});

it('a drawing gets a concept that shows it', async () => {
  await program.store([drawing('drw_1')]);
  const { id, type } = await restore('drw_1');
  expect(type).toBe('concept');
  expect(await program.ask('GET', `/documents/${id as string}?format=blocks`)).toMatchObject({
    blocks: [{ type: 'drawing', props: { drawingId: 'drw_1' } }],
  });
  expect(await restore('drw_1')).toMatchObject({ error: { code: 'not_found' } });
});

it('leaves alone what belongs to somebody, or is being saved just now', async () => {
  await program.store([
    text('doc_1', 'words'),
    concept('cpt_1', { documentId: 'doc_1' }),
    text('doc_2', 'words'),
  ]);
  await env.DB.prepare("UPDATE documents SET updated_at = ?1 WHERE id = 'doc_2'")
    .bind(new Date().toISOString())
    .run();
  for (const id of ['doc_1', 'doc_2', 'cpt_1', 'nothing'])
    expect(await restore(id)).toMatchObject({ error: { code: 'not_found' } });
});
