import { beforeEach, expect, it, vi } from 'vitest';
import { deleteConcepts, markdownToBlocks, updateConcepts, type Id } from '@/domain';
import { openApp, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

const titles = async (app: App, id: Id) => (await app.findMentions(id)).map(({ title }) => title);
const version = (app: App) => app.useMentionsVersion.getState();

/** "Flash sale", and "Queue" with a text. */
async function openWithTexts() {
  const app = await openApp();
  const flashSale = app.addConcept('Flash sale');
  const link = `It works like a [Flash sale](/concepts/${flashSale.id}).`;
  const queue = app.addConcept('Queue');
  const textId = app.createDocument(queue.id, markdownToBlocks('Waiting'));
  app.transact({ label: 'Write' }, (tx) => updateConcepts(tx, [queue.id], { documentId: textId }));
  await app.persistence.flush();
  return { app, flashSale, queue, textId, link };
}

it('finds a link that was written a moment ago', async () => {
  const { app, flashSale, textId, link } = await openWithTexts();
  expect(await titles(app, flashSale.id)).toEqual([]);
  app.addWaitingInput({}, () => app.saveDocument(textId, markdownToBlocks(link)));
  expect(await titles(app, flashSale.id)).toEqual(['Queue']);
});

it('says when to ask again, but not for every change of a text', async () => {
  const { app, flashSale, queue, textId, link } = await openWithTexts();
  const write = async (markdown: string) => {
    const before = version(app);
    app.saveDocument(textId, markdownToBlocks(markdown));
    await app.persistence.flush();
    return version(app) - before;
  };
  expect(await write('Waiting in a line')).toBe(0);
  expect(await write(link)).toBe(1);
  expect(await write('No link any more')).toBe(1);
  await write(link);
  expect(await titles(app, flashSale.id)).toEqual(['Queue']);

  const before = version(app);
  app.transact({ label: 'Delete' }, (tx) => deleteConcepts(tx, [queue.id]));
  await app.persistence.flush();
  expect(version(app)).toBeGreaterThan(before);
  expect(await titles(app, flashSale.id)).toEqual([]);
});

it('says so in other tabs and on other computers as well', async () => {
  const { app, textId, link } = await openWithTexts();
  const other = await openApp({ on: 2 });
  const before = version(other);
  app.saveDocument(textId, markdownToBlocks(link));
  await app.persistence.flush();
  await other.checkOrFail();
  await vi.waitFor(() => expect(version(other)).toBeGreaterThan(before));
});

it('has nothing to say about a concept that nobody has stored', async () => {
  const app = await openApp();
  expect(await titles(app, 'cpt_nowhere')).toEqual([]);
});
