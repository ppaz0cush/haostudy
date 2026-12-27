import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

interface Saved {
  concepts: { id: string; title: string }[];
}

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
});

const save = (concept: object, by = ai) => by.use<Saved>('save_concepts', { concepts: [concept] });
const total = async () => (await program.ask<{ total: number }>('GET', '/concepts')).total;

it('a call that is repeated because its answer was lost creates nothing twice', async () => {
  const first = await save({ title: 'Tủ lạnh 🧊' });
  const again = await save({ title: 'Tủ lạnh 🧊' });
  expect(again).toMatchObject({ concepts: first.concepts, job: first.job });
  expect(again.repeated).toBeTruthy();
  expect(await total()).toBe(1);

  const other = await startWriter('write', 'ChatGPT');
  expect((await save({ title: 'Tủ lạnh 🧊' }, other)).repeated).toBeUndefined();
  expect(await total()).toBe(2);
});

it('what was deleted or is wanted again later is created again', async () => {
  const { concepts } = await save({ title: 'A' });
  await program.ask('DELETE', `/concepts/${concepts[0]!.id}`);
  expect((await save({ title: 'A' })).repeated).toBeUndefined();
  expect(await total()).toBe(1);

  await env.DB.prepare('UPDATE remembered_answers SET at = ?1')
    .bind(new Date(Date.now() - 11 * 60_000).toISOString())
    .run();
  expect((await save({ title: 'A' })).repeated).toBeUndefined();
  expect(await total()).toBe(2);
});

it('changing something back and forth is done every time', async () => {
  const id = await program.create('/concepts', { title: 'A' });
  const titleOf = async () => (await program.ask('GET', `/concepts/${id}`)).title;
  for (const title of ['B', 'A', 'B', 'A']) {
    expect((await save({ id, title })).repeated).toBeUndefined();
    expect(await titleOf()).toBe(title);
  }
  await program.ask('PATCH', `/concepts/${id}`, { title: 'By the user' });
  await save({ id, title: 'A' });
  expect(await titleOf()).toBe('A');
});

it('a paragraph that is added twice on purpose is added once within a moment, and again after an edit', async () => {
  const id = await program.create('/concepts', { title: 'A' });
  const add = () =>
    ai.use('edit_text', { id, changes: [{ action: 'add_at_end', markdown: 'Same' }] });
  await add();
  expect((await add()).repeated).toBeTruthy();
  await program.ask('POST', `/documents/${id}/blocks`, { markdown: 'By the user' });
  expect((await add()).repeated).toBeUndefined();
  expect(await program.ask('GET', `/documents/${id}?format=text`)).toMatchObject({
    text: 'Same\nBy the user\nSame',
  });
});

it('calls at the same moment are all carried out, and none overwrites another one', async () => {
  const id = await program.create('/concepts', { title: 'A' });
  const answers = await Promise.all([
    save({ id, description: 'By the AI' }),
    program.ask('PATCH', `/concepts/${id}`, { title: 'By the user' }),
    ai.use('edit_text', { id, changes: [{ action: 'add_at_end', markdown: 'Text' }] }),
    save({ title: 'New' }),
  ]);
  expect(answers.map(({ error }) => error)).toEqual(answers.map(() => undefined));
  expect(await program.ask('GET', `/concepts/${id}?include=document`)).toMatchObject({
    title: 'By the user',
    description: 'By the AI',
    document: { markdown: 'Text\n' },
  });
});
