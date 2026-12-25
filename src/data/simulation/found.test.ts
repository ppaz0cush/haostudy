import { beforeEach, expect, it, vi } from 'vitest';
import {
  deleteQuestions,
  markdownToBlocks,
  recordReview,
  updateConcepts,
  updateQuestions,
  type Drawing,
  type DrawingContent,
  type RichDocument,
  type Tx,
} from '@/domain';
import { openApp, resetBrowser, type App } from '../testing-tabs';

/**
 * What the simulation has found and nobody has repaired yet, as short as possible. A test that stops failing says so.
 * Then `it.fails` becomes `it`, and the test moves to the ones of the file that was wrong.
 */
beforeEach(resetBrowser);

const act = (app: App, change: (tx: Tx) => void) => app.transact({ label: 'Change' }, change);
const drawingOf = (text: string): DrawingContent => ({
  format: 'test',
  formatVersion: 1,
  scene: { elements: [text] },
  files: {},
  plainText: text,
});

it.fails(
  'keeps what was typed right before a deletion when it is restored after another deletion elsewhere',
  async () => {
    const app = await openApp();
    const { id } = app.addQuestion('What is Redis?');
    await app.persistence.flush();
    const other = await openApp({ on: 2 });

    app.control.fail = true;
    act(app, (tx) => updateQuestions(tx, [id], { title: 'Only typed here' }));
    act(app, (tx) => deleteQuestions(tx, [id]));
    act(other, (tx) => deleteQuestions(tx, [id]));
    await other.persistence.flush();

    // Only this request gets lost. So the tab does not hear that somebody else has deleted it as well.
    vi.spyOn(app.disturbed, 'fetchChanges').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { entries } = await app.readTrash();
    await app.restoreFromTrash(entries[0]!.step, 'Restore');
    app.control.fail = false;
    await app.persistence.flush();

    const { states } = await app.readHistory('questions', id);
    const titles = states.map(({ value }) => value.title);
    const shown = app.useEntities.getState().questions.get(id)?.title;
    expect([...titles, shown]).toContain('Only typed here');
  },
);

it.fails(
  'keeps what one closed tab had typed when another one had deleted the record',
  async () => {
    const app = await openApp();
    const { id } = app.addQuestion('What is Redis?');
    await app.persistence.flush();
    const other = await openApp();

    for (const tab of [app, other]) tab.control.fail = true;
    act(app, (tx) => updateQuestions(tx, [id], { title: 'Typed in one tab' }));
    act(other, (tx) => updateQuestions(tx, [id], { title: 'Typed in the other' }));
    act(other, (tx) => deleteQuestions(tx, [id]));
    for (const tab of [app, other]) {
      tab.persistence.secure();
      tab.close();
    }

    const next = await openApp();
    await next.persistence.flush();
    const { states } = await next.readHistory('questions', id);
    const titles = states.map(({ value }) => value.title);
    expect(titles).toEqual(expect.arrayContaining(['Typed in the other', 'Typed in one tab']));
  },
);

it.fails(
  'counts the reviews of a question again when it comes back without one of them',
  async () => {
    const app = await openApp();
    const { id } = app.addQuestion('What is Redis?');
    await app.persistence.flush();
    const other = await openApp({ on: 2 });

    // The review is stored, but this tab does not know. So it stores the review again, and deletes it on its own.
    app.control.losesAnswers = true;
    act(app, (tx) => recordReview(tx, id, 4));
    await app.persistence.flush();
    await other.checkNow();
    act(other, (tx) => deleteQuestions(tx, [id]));
    await other.persistence.flush();
    app.control.losesAnswers = false;
    await app.persistence.flush();

    await other.checkNow();
    const { entries } = await other.readTrash();
    const withQuestion = entries.find(({ deleted }) => deleted.questions);
    await other.restoreFromTrash(withQuestion!.step, 'Restore');
    const { questions, questionReviews } = other.useEntities.getState();
    expect(questions.get(id)?.reviewCount).toBe(questionReviews.size);
  },
);

it.fails(
  'adds work to data that was put aside only once, although the first answer got lost',
  async () => {
    const app = await openApp();
    app.saveDocument('doc_1', markdownToBlocks('one'));
    await app.persistence.flush();
    const other = await openApp({ on: 2 });
    const write = (text: string) => {
      const [block] = app.getCachedDocument('doc_1')!.blocks;
      app.saveDocument('doc_1', [{ ...block!, content: [{ type: 'text', text, styles: {} }] }]);
    };
    app.control.isOffline = true;
    write('one two');
    await other.replaceWorkspace(other.emptySnapshot());

    app.control.isOffline = false;
    const { save } = app.disturbed;
    vi.spyOn(app.disturbed, 'save').mockImplementation(async (batch) => {
      const result = await save(batch);
      if (!batch.isLate) return result;
      write('one two three');
      throw new TypeError('Failed to fetch');
    });
    const reload = vi.spyOn(window.location, 'reload');
    await app.checkNow();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    app.close();

    const next = await openApp();
    await next.bringBackLatest();
    const last = await openApp();
    await last.loadDocument('doc_1');
    expect(last.getCachedDocument('doc_1')?.plainText).toBe('one two three');
  },
);

it.fails(
  'keeps the reviews of a question in data that was put aside when it is not deleted after all',
  async () => {
    const app = await openApp();
    const { id } = app.addQuestion('What is Redis?');
    act(app, (tx) => recordReview(tx, id, 4));
    await app.persistence.flush();
    const [deleting, writing] = [await openApp(), await openApp({ on: 2 })];
    for (const tab of [deleting, writing]) tab.control.isOffline = true;
    act(deleting, (tx) => deleteQuestions(tx, [id]));
    await new Promise((resolve) => setTimeout(resolve, 5));
    act(writing, (tx) => updateQuestions(tx, [id], { title: 'What is Redis for?' }));
    await app.replaceWorkspace(app.emptySnapshot());

    // The later change wins, so the question stays. In the current data, its review would stay with it.
    for (const tab of [writing, deleting]) {
      tab.persistence.secure();
      tab.close();
      await openApp({ on: tab === writing ? 2 : 1 });
    }
    const next = await openApp();
    await next.bringBackLatest();
    const last = await openApp();
    const { questions, questionReviews } = last.useEntities.getState();
    expect(questions.get(id)?.title).toBe('What is Redis for?');
    expect(questionReviews.size).toBe(1);
  },
);

it.fails(
  'counts a review in data that was put aside when there was no space for its question',
  async () => {
    const app = await openApp();
    const { id } = app.addQuestion('What is Redis?');
    act(app, (tx) => updateQuestions(tx, [id], { note: 'A long note. '.repeat(200) }));
    await app.persistence.flush();
    const other = await openApp({ on: 2 });
    app.control.isOffline = true;
    app.place.computer.storage.limit(2000);
    act(app, (tx) => recordReview(tx, id, 4));
    app.persistence.secure();
    app.close();
    await other.replaceWorkspace(other.emptySnapshot());

    await (await openApp()).bringBackLatest();
    const { questions, questionReviews } = (await openApp()).useEntities.getState();
    expect(questionReviews.size).toBe(1);
    expect(questions.get(id)?.reviewCount).toBe(1);
  },
);

it.fails('keeps a text when there was no space for the concept that it belongs to', async () => {
  const app = await openApp();
  const { id } = app.addConcept('Redis');
  act(app, (tx) => updateConcepts(tx, [id], { description: 'A long description. '.repeat(200) }));
  await app.persistence.flush();
  app.control.isOffline = true;
  app.place.computer.storage.limit(2000);
  const documentId = app.createDocument(id, markdownToBlocks('Typed before the crash'));
  act(app, (tx) => updateConcepts(tx, [id], { documentId }));
  app.persistence.secure();
  app.close();

  // The concept seems to have no text, so the first words that somebody writes about it create one.
  const next = await openApp();
  next.createDocument(id, markdownToBlocks('Typed afterwards'), []);
  await next.persistence.flush();
  const { plainText } = (await next.gateway.getContent('documents', documentId)) as RichDocument;
  expect(plainText).toContain('Typed afterwards');
  expect(plainText).toContain('Typed before the crash');
});

it.fails('keeps what another computer has drawn while the drawing is being opened', async () => {
  const app = await openApp();
  const id = app.createDrawing(drawingOf('One'));
  await app.persistence.flush();
  const other = await openApp({ on: 2 });
  await other.reserveDrawing(id);

  // The answer takes longer than the other computer needs for saving and this tab for hearing of it.
  const { getContent } = app.disturbed;
  vi.spyOn(app.disturbed, 'getContent').mockImplementationOnce(async (table, asked) => {
    const answer = await getContent(table, asked);
    const { content } = other.getCachedDrawing(id)!;
    other.saveDrawing(id, drawingOf('Two'), { basedOn: content, newFiles: [] });
    await other.persistence.flush();
    await app.checkNow();
    return answer;
  });
  await app.reserveDrawing(id);
  const { content } = app.getCachedDrawing(id)!;
  app.saveDrawing(id, drawingOf('Three'), { basedOn: content, newFiles: [] });
  await app.persistence.flush();

  const { content: latest, conflicts } = (await app.gateway.getContent('drawings', id)) as Drawing;
  const { earlier } = await app.readVersions('drawings', id);
  const versions = await Promise.all(
    earlier.map(({ revision }) => app.readVersion('drawings', id, revision)),
  );
  const kept = [latest, ...conflicts, ...versions.map((version) => version.content)];
  expect(kept.map(({ plainText }) => plainText)).toContain('Two');
});
