import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';
import { concept, connection, text } from '../../testing/records';

interface Thing {
  id: string;
  title: string;
  hasText: boolean;
  because?: string[];
}
interface Preview {
  goes: Thing[];
  stays: Thing[];
  total: { goes: number; stays: number };
}

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
});

const preview = (conceptIds: string[], more: object = {}) =>
  ai.use<Preview>('preview_deletion', { job: undefined, conceptIds, ...more });
const column = async (sql: string) =>
  (await env.DB.prepare(sql).all<{ it: string }>()).results.map(({ it: value }) => value);
const titles = () => column('SELECT title AS it FROM concepts ORDER BY title');
const linkTo = (...ids: string[]) => ({
  document: { markdown: ids.map((id) => `See [it](/concepts/${id})`).join('\n\n') },
});

it('an AI sees what would go with a page, deletes just that, and all of it can come back', async () => {
  const create = (title: string, more: object = {}) =>
    program.create('/concepts', { title, ...more });
  const deep = await create('Deep', { document: { markdown: 'Của tôi 📚' } });
  const alone = await create('Alone', linkTo(deep));
  const linked = await create('Linked elsewhere');
  const joined = await create('Joined elsewhere');
  const page = await create('Bảng của tôi', linkTo(alone, linked, joined));
  await create('Elsewhere', linkTo(linked));
  await program.connect(await create('Other'), joined);

  const { goes, stays, total } = await preview([page]);
  expect(goes.map(({ title, hasText }) => [title, hasText])).toEqual([
    ['Bảng của tôi', true],
    ['Alone', true],
    ['Deep', true],
  ]);
  expect(stays.map(({ title }) => title).toSorted()).toEqual([
    'Joined elsewhere',
    'Linked elsewhere',
  ]);
  for (const { because } of stays) expect(because).toHaveLength(1);
  expect(total).toEqual({ goes: 3, stays: 2 });

  // What he wants to keep stays with what is on its page.
  expect((await preview([page], { keep: [alone] })).total).toEqual({ goes: 1, stays: 3 });

  const before = await titles();
  const records = goes.map(({ id }) => ({ type: 'concept', id }));
  const { deleted, job } = await ai.use<{ deleted: object }>('delete_records', { records });
  expect(deleted).toEqual({ concept: 3 });
  expect(await titles()).toEqual(['Elsewhere', 'Joined elsewhere', 'Linked elsewhere', 'Other']);
  expect(await ai.steps()).toBe(1);
  await ai.use('undo_ai_job', { job });
  expect(await titles()).toEqual(before);
});

it('two that go together do not keep what is only used by both', async () => {
  await program.store([
    concept('cpt_shared'),
    ...['a', 'b'].map((name) => text(`doc_${name}`, name)),
    ...['a', 'b'].map((name) => concept(`cpt_${name}`, { documentId: `doc_${name}` })),
  ]);
  for (const id of ['cpt_a', 'cpt_b']) {
    await program.ask('PUT', `/documents/${id}`, linkTo('cpt_shared').document);
  }
  expect((await preview(['cpt_a'])).total).toEqual({ goes: 1, stays: 1 });
  expect((await preview(['cpt_a', 'cpt_b'])).total).toEqual({ goes: 3, stays: 0 });
});

it('looks in Life when it is about Life, and says when there is no such concept', async () => {
  const life = await program.startLife();
  const id = await life.create('/concepts', { title: 'Lãi kép' });
  expect((await preview([id])).error).toContain('If it is in Life');
  expect((await preview([id], { workspace: 'life' })).goes).toMatchObject([
    { id, url: `http://localhost/life/concepts/${id}` },
  ]);
});

it('a line between two concepts says that the other one is used', async () => {
  await program.store([
    concept('cpt_a'),
    concept('cpt_b'),
    concept('cpt_c'),
    connection('rel_1', 'cpt_b', 'cpt_c', 'rlt_related'),
  ]);
  await program.ask('PUT', '/documents/cpt_a', linkTo('cpt_b').document);
  expect((await preview(['cpt_a'])).stays).toMatchObject([
    { id: 'cpt_b', because: [expect.stringContaining('cpt_c')] },
  ]);
});
