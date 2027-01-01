import { beforeEach, expect, it, vi } from 'vitest';
import { markdownToBlocks, updateConcepts } from '@/domain';
import { openApp, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

/** Where a tab believes that this concept is used. It decides what goes along when he deletes something. */
const leadingTo = (app: App, id: string) =>
  [...app.presentLeads().texts].flatMap(([text, { conceptIds }]) =>
    conceptIds.includes(id) ? [text] : [],
  );

it('knows a link at once, on another computer as soon as it is stored, and forgets it with the link', async () => {
  const [app, other] = [await openApp(), await openApp({ on: 2 })];
  const sale = app.addConcept('Flash sale');
  const queue = app.addConcept('Queue');
  const text = app.createDocument(queue.id, markdownToBlocks('Waiting'));
  app.transact({ label: 'Write' }, (tx) => updateConcepts(tx, [queue.id], { documentId: text }));
  await app.persistence.flush();
  expect(leadingTo(app, sale.id)).toEqual([]);

  app.saveDocument(text, markdownToBlocks(`Like a [sale](/life/concepts/${sale.id}#b1).`));
  expect(leadingTo(app, sale.id)).toEqual([text]);
  await app.persistence.flush();
  await other.checkOrFail();
  await vi.waitFor(() => expect(leadingTo(other, sale.id)).toEqual([text]));

  await other.loadDocument(text);
  other.saveDocument(text, markdownToBlocks('No link any more'));
  await other.persistence.flush();
  await vi.waitFor(() => expect(leadingTo(other, sale.id)).toEqual([]));
  await app.checkOrFail();
  await vi.waitFor(() => expect(leadingTo(app, sale.id)).toEqual([]));
});
