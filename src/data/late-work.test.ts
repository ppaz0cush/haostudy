import { beforeEach, expect, it, vi } from 'vitest';
import {
  createRelationship,
  deleteConcepts,
  markdownToBlocks,
  QUESTION_TYPE_ID,
  recordResult,
  updateConcepts,
  type Tx,
} from '@/domain';
import { runSql } from './testing-server';
import { openApp, resetBrowser, type App } from './testing-tabs';

/**
 * All data is replaced while a tab has work that is not saved. It belongs to the data that was put aside, and has to be
 * in there when the user brings that back.
 */
beforeEach(resetBrowser);

const act = <T>(app: App, change: (tx: Tx) => T): T => app.transact({ label: 'Change' }, change);
const later = () => new Promise((resolve) => setTimeout(resolve, 5));
const replaceEverything = (app: App) => app.replaceWorkspace(app.emptySnapshot());

function close(app: App): void {
  app.persistence.secure();
  app.close();
}

/** Changes the first line of a document, like somebody who goes on typing. */
function write(app: App, text: string): void {
  const [first, ...others] = app.getCachedDocument('doc_1')!.blocks;
  app.saveDocument('doc_1', [
    { ...first!, content: [{ type: 'text', text, styles: {} }] },
    ...others,
  ]);
}

/** Opens the app again, brings back the data that was put aside, and returns the app as it is then. */
async function bringBack(): Promise<App> {
  await (await openApp()).bringBackLatest();
  const app = await openApp();
  await app.persistence.flush();
  return app;
}

it('is added once, and takes nothing away that others have written', async () => {
  const a = await openApp();
  a.saveDocument('doc_1', markdownToBlocks('one'));
  await a.persistence.flush();
  const b = await openApp({ on: 2 });
  // The first tab never gets to see this.
  await b.loadDocument('doc_1');
  const { blocks } = b.getCachedDocument('doc_1')!;
  const [other] = markdownToBlocks('From elsewhere');
  b.saveDocument('doc_1', [...blocks, { ...other!, id: 'another' }]);
  await replaceEverything(b);

  const reload = vi.spyOn(window.location, 'reload');
  a.control.latency = 50;
  write(a, 'one two');
  void a.persistence.flush();
  await new Promise((resolve) => setTimeout(resolve, 130));
  write(a, 'one two three');
  await vi.waitFor(() => expect(reload).toHaveBeenCalled(), { timeout: 5000 });
  close(a);

  const last = await bringBack();
  await last.loadDocument('doc_1');
  expect(last.getCachedDocument('doc_1')?.plainText).toBe('one two three\nFrom elsewhere');
});

it('is added once, although the first answer got lost and the user went on typing', async () => {
  const app = await openApp();
  app.saveDocument('doc_1', markdownToBlocks('one'));
  await app.persistence.flush();
  const other = await openApp({ on: 2 });
  app.control.isOffline = true;
  write(app, 'one two');
  await replaceEverything(other);

  app.control.isOffline = false;
  const { save } = app.disturbed;
  vi.spyOn(app.disturbed, 'save').mockImplementation(async (batch) => {
    const result = await save(batch);
    if (!batch.isLate) return result;
    write(app, 'one two three');
    throw new TypeError('Failed to fetch');
  });
  const reload = vi.spyOn(window.location, 'reload');
  await app.checkNow();
  await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  app.close();

  const last = await bringBack();
  await last.loadDocument('doc_1');
  expect(last.getCachedDocument('doc_1')?.plainText).toBe('one two three');
});

it('is in the history if somebody had overruled it before', async () => {
  const [a, b] = [await openApp(), await openApp({ on: 2 })];
  const { id } = a.addConcept('Cache');
  await a.persistence.flush();
  await b.checkNow();
  a.control.isOffline = true;
  act(a, (tx) => updateConcepts(tx, [id], { missed: 'Overruled' }));
  await later();
  act(b, (tx) => updateConcepts(tx, [id], { missed: 'Later' }));
  await replaceEverything(b);
  close(a);

  await bringBack();
  expect(Object.keys(localStorage).filter((key) => key.includes(':changes:'))).toEqual([]);
  const changes = await runSql("SELECT before FROM changes WHERE kind = 'lost'");
  expect(JSON.stringify(changes)).toContain('Overruled');
});

it('leaves everything that belongs to a record which is not deleted after all', async () => {
  const [a, b] = [await openApp(), await openApp({ on: 2 })];
  const concept = a.addConcept('Redis');
  const { id } = a.addConcept('What is Redis?', { typeId: QUESTION_TYPE_ID });
  act(a, (tx) => createRelationship(tx, { sourceId: id, targetId: concept.id, label: 'hỏi về' }));
  act(a, (tx) => recordResult(tx, id, 'good'));
  await a.persistence.flush();
  await b.checkNow();
  for (const app of [a, b]) app.control.isOffline = true;
  act(a, (tx) => deleteConcepts(tx, [id]));
  act(a, (tx) => deleteConcepts(tx, [concept.id]));
  await later();
  act(b, (tx) => updateConcepts(tx, [id], { title: 'What is Redis for?' }));
  act(b, (tx) => updateConcepts(tx, [concept.id], { missed: 'In memory' }));
  await replaceEverything(await openApp({ on: 3 }));

  for (const app of [a, b]) close(app);
  await (await openApp({ on: 3 })).bringBackLatest();

  // The later change arrives first, and it wins.
  for (const on of [2, 1]) await (await openApp({ on })).persistence.flush();
  const { concepts, relationships, practiceResults } = (await openApp()).useEntities.getState();
  expect(concepts.get(concept.id)?.missed).toBe('In memory');
  expect(concepts.get(id)).toMatchObject({ title: 'What is Redis for?', practiceCount: 1 });
  expect([...relationships.values()]).toMatchObject([
    { sourceId: id, targetId: concept.id, label: 'hỏi về' },
  ]);
  expect(practiceResults.size).toBe(1);
});

it('is counted, although this browser had no space for the concept of a result', async () => {
  const app = await openApp();
  const { id } = app.addConcept('What is Redis?', {
    typeId: QUESTION_TYPE_ID,
    missed: 'A long note. '.repeat(200),
  });
  await app.persistence.flush();
  const other = await openApp({ on: 2 });
  app.control.isOffline = true;
  app.place.computer.storage.limit(2000);
  act(app, (tx) => recordResult(tx, id, 'good'));
  close(app);
  await replaceEverything(other);

  const { concepts, practiceResults } = (await bringBack()).useEntities.getState();
  expect(practiceResults.size).toBe(1);
  expect(concepts.get(id)?.practiceCount).toBe(1);
});
