import { beforeEach, expect, it } from 'vitest';
import type { MentionPage } from '@/contract';
import { startProgram, type Program } from '../testing/program';
import { concept, text } from '../testing/records';

let program: Program;
let flashSale: string;
beforeEach(async () => {
  program = await startProgram();
  flashSale = await program.create('/concepts', { title: 'Flash sale' });
});

const find = (id: string, more = '') =>
  program.ask<MentionPage>('GET', `/mentions?of=${id}${more}`);
const titles = async (id: string) => (await find(id)).items.map(({ title }) => title);
const linking = (id: string, words = 'it') => ({ markdown: `See [${words}](/concepts/${id}).` });

it('finds the pages that link to a concept, with the blocks', async () => {
  const question = await program.create('/concepts', {
    title: 'Design Ticketmaster',
    type: 'question',
    document: {
      markdown: `Intro\n\n- One\n  - [Flash sale](/concepts/${flashSale})\n\nAgain [here](/concepts/${flashSale}#b1).`,
    },
  });
  const queue = await program.create('/concepts', {
    title: 'Waiting room',
    document: linking(flashSale),
  });
  await program.create('/concepts', { title: 'Other', document: { markdown: 'Flash sale' } });

  const { items, total, next } = await find(flashSale);
  expect(items).toMatchObject([
    { id: question, title: 'Design Ticketmaster' },
    { id: queue, title: 'Waiting room' },
  ]);
  expect({ total, next }).toEqual({ total: 2, next: null });
  const { parts } = await program.ask<{ parts: { id: string; markdown: string }[] }>(
    'GET',
    `/documents/${question}?format=parts`,
  );
  const last = parts.at(-1)!;
  expect(last.markdown).toContain('Again');
  expect(items[0]!.blockIds).toHaveLength(2);
  expect(items[0]!.blockIds[1]).toBe(last.id);
});

it('finds a link whichever address somebody has copied', async () => {
  const addresses = ['/tech', 'https://study.example/tech', ''];
  await program.store(
    addresses.flatMap((start, index) => {
      const href = `${start}/concepts/${flashSale}`;
      const link = { type: 'link', href, content: [{ type: 'text', text: 'it', styles: {} }] };
      const block = { id: 'blk_1', type: 'paragraph', props: {}, content: [link], children: [] };
      const document = text(`doc_${index}`, 'it');
      return [
        { ...document, value: { ...document.value, blocks: JSON.stringify([block]) } as never },
        concept(`cpt_${index}`, { title: `From "${start}"`, documentId: `doc_${index}` }),
      ];
    }),
  );
  expect((await titles(flashSale)).toSorted()).toEqual(
    addresses.map((start) => `From "${start}"`).toSorted(),
  );
});

it('does not take a similar address or a mere text for a link', async () => {
  await program.create('/concepts', { title: 'Longer id', document: linking(`${flashSale}-2`) });
  await program.create('/concepts', {
    title: 'Code',
    document: { markdown: `\`\`\`\n/concepts/${flashSale}\n\`\`\`` },
  });
  expect(await titles(flashSale)).toEqual([]);
});

it('leaves out the text itself, and what does not link to it any more', async () => {
  const id = await program.create('/concepts', { title: 'Queue', document: linking(flashSale) });
  await program.ask('PUT', `/documents/${flashSale}`, linking(flashSale));
  expect(await titles(flashSale)).toEqual(['Queue']);
  await program.ask('DELETE', `/concepts/${id}`);
  expect(await titles(flashSale)).toEqual([]);
});

it('is answered in pages', async () => {
  for (const title of ['b', 'A', 'c']) {
    await program.create('/concepts', { title, document: linking(flashSale) });
  }
  const { items, total, next } = await find(flashSale, '&limit=2');
  expect([items.map(({ title }) => title), total, next]).toEqual([['A', 'b'], 3, 2]);
});

it('says when there is no such concept', async () => {
  const { error } = await program.ask('GET', '/mentions?of=cpt_nope');
  expect(error?.message).toMatch(/There is no concept "cpt_nope"/);
});
