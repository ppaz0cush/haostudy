import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createTopic,
  deleteConcepts,
  deleteTopic,
  markdownToBlocks,
  QUESTION_TYPE_ID,
  recordResult,
  updateConcepts,
  type Concept,
  type Tx,
} from '@/domain';
import { runSql } from './testing-server';
import { openApp, resetBrowser, saveElsewhere, type App } from './testing-tabs';
import { openZip } from './zip';

/** What was written but not saved yet meets a crash, another tab, another computer, or a server that does not answer. */
beforeEach(resetBrowser);

const act = <T>(app: App, change: (tx: Tx) => T): T => app.transact({ label: 'Change' }, change);
const describeConcept = (app: App, id: string, missed: string) =>
  act(app, (tx) => updateConcepts(tx, [id], { missed }));

/** Everything that the server or this browser still knows, with the history and the trash. */
const isKnown = async (text: string): Promise<boolean> => {
  const tables = ['concepts', 'concepts', 'documents', 'changes'];
  const rows = await Promise.all(tables.map((table) => runSql(`SELECT * FROM ${table}`)));
  return JSON.stringify([rows, Object.entries(localStorage)]).includes(text);
};

/** Another computer edits the same concept a minute later. */
const editElsewhere = (app: App, concept: Concept, patch: Partial<Concept>) =>
  saveElsewhere(app, {
    table: 'concepts',
    id: concept.id,
    value: { ...concept, ...patch, updatedAt: new Date(Date.now() + 60_000).toISOString() },
  });

const close = (...apps: App[]) => {
  for (const app of apps) {
    app.persistence.secure();
    app.close();
  }
};

it('is not called saved after the next start, before it is', async () => {
  const app = await openApp();
  await app.persistence.flush();
  app.control.isOffline = true;
  app.addConcept('Written without a connection');
  close(app);

  const next = await openApp();
  expect(next.useSaveStatus.getState()).toMatchObject({ phase: 'pending', unsaved: 1 });
  await next.persistence.flush();
  expect(next.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
});

it('is there after a start that has worked only at the second attempt', async () => {
  const app = await openApp();
  await app.persistence.flush();
  app.control.isOffline = true;
  app.addConcept('Written without a connection');
  close(app);

  const next = await openApp({ startsLater: true });
  let requests = 0;
  next.control.travel = (arrive, isReading) => {
    if (!isReading && ++requests === 1) throw new TypeError('Failed to fetch');
    return arrive();
  };
  await expect(next.startWorkspace(next.disturbed)).rejects.toThrow('not reachable');
  expect(await next.startWorkspace(next.disturbed)).toBe(true);
  const titles = [...next.useEntities.getState().concepts.values()].map(({ title }) => title);
  expect(titles).toEqual(['Written without a connection']);
  expect(next.useSaveStatus.getState()).toMatchObject({ phase: 'pending', unsaved: 1 });
});

it('is not called safe when this browser has no space for it, and can be downloaded', async () => {
  const app = await openApp();
  await app.persistence.flush();
  app.control.isOffline = true;
  app.place.computer.storage.limit(1000);
  app.addConcept('Short');
  const { id } = app.addConcept('Long', { missed: 'Nowhere else. '.repeat(200) });
  const url = app.addAttachment(new File(['png'], 'diagram.png', { type: 'image/png' }));
  await app.persistence.flush();
  expect(app.useSaveStatus.getState()).toMatchObject({ phase: 'error', isSecured: false });

  const files = await openZip((await app.rescueData()).file);
  const texts = [...files.keys()].filter((path) => /^unsaved\/\d+\.json$/.test(path));
  const contents = await Promise.all(texts.map(async (path) => (await files.get(path)!()).text()));
  expect(contents.join()).toContain('Nowhere else.');
  const image = files.get(`unsaved/files/${url.replace('attachment:', '')} diagram.png`)!;
  expect(await (await image()).text()).toBe('png');

  app.control.isOffline = false;
  await app.persistence.flush();
  expect(app.useSaveStatus.getState()).toMatchObject({ phase: 'saved', isSecured: true });
  expect(app.useEntities.getState().concepts.has(id)).toBe(true);
});

it('is announced when this version cannot read it', async () => {
  const app = await openApp();
  expect(app.useUnreadable.getState().count).toBe(0);
  const { id: workspaceId } = (await app.gateway.loadWorkspace())!;
  const at = new Date().toISOString();
  const newer = { version: 99, workspaceId, entries: [{ table: 'x', id: '1', at }], lost: [] };
  localStorage.setItem('haostudy:changes:newer', JSON.stringify(newer));
  localStorage.setItem('haostudy:changes:damaged', '{');
  close(app);
  const next = await openApp();
  expect(next.useUnreadable.getState().count).toBe(2);
});

describe('something that is deleted before it was saved', () => {
  it('is in the trash', async () => {
    const app = await openApp();
    app.control.isOffline = true;
    const { id } = app.addConcept('How does ZGC work?', {
      typeId: QUESTION_TYPE_ID,
      missed: 'An hour of notes',
    });
    act(app, (tx) => recordResult(tx, id, 'good'));
    act(app, (tx) => deleteConcepts(tx, [id]));
    app.control.isOffline = false;
    await app.persistence.flush();

    const { entries } = await app.readTrash();
    expect(entries).toMatchObject([{ items: [{ name: 'How does ZGC work?' }] }]);
    await app.restoreFromTrash(entries[0]!.step, 'Restore');
    const { concepts, practiceResults } = app.useEntities.getState();
    expect(concepts.get(id)).toMatchObject({ missed: 'An hour of notes', practiceCount: 1 });
    expect(practiceResults.size).toBe(1);
  });

  it('comes back with its latest edits, and the version before them stays in the history', async () => {
    const app = await openApp();
    const { id } = app.addConcept('ZGC', { typeId: QUESTION_TYPE_ID, missed: 'First version' });
    await app.persistence.flush();
    app.control.isOffline = true;
    act(app, (tx) => updateConcepts(tx, [id], { missed: 'An hour of notes' }));
    act(app, (tx) => deleteConcepts(tx, [id]));
    close(app);

    // Also after the tab was closed.
    const next = await openApp();
    await next.persistence.flush();
    const { entries } = await next.readTrash();
    await next.restoreFromTrash(entries[0]!.step, 'Restore');
    expect(next.useEntities.getState().concepts.get(id)?.missed).toBe('An hour of notes');
    expect(await isKnown('First version')).toBe(true);
  });

  it('comes back with its latest edits, also when it had lost a link shortly before', async () => {
    const app = await openApp();
    const topic = act(app, (tx) => createTopic(tx, { name: 'Java' }));
    const { id } = app.addConcept('ZGC', { topicIds: [topic.id] });
    await app.persistence.flush();
    app.control.isOffline = true;
    act(app, (tx) => deleteTopic(tx, topic.id));
    describeConcept(app, id, 'An hour of notes');
    act(app, (tx) => deleteConcepts(tx, [id]));
    app.control.isOffline = false;
    await app.persistence.flush();

    const { entries } = await app.readTrash();
    const { step } = entries.find(({ items }) => items.some(({ name }) => name === 'ZGC'))!;
    await app.restoreFromTrash(step, 'Restore');
    expect(app.useEntities.getState().concepts.get(id)?.missed).toBe('An hour of notes');
  });

  it('comes back with what another tab had written into it', async () => {
    const [a, b] = [await openApp(), await openApp()];
    const { id } = a.addConcept('ZGC');
    await a.persistence.flush();
    await b.checkNow();
    a.control.isOffline = b.control.isOffline = true;
    describeConcept(a, id, 'From the first tab');
    await new Promise((resolve) => setTimeout(resolve, 5));
    act(b, (tx) => deleteConcepts(tx, [id]));
    close(a, b);

    const next = await openApp();
    await next.persistence.flush();
    const { entries } = await next.readTrash();
    await next.restoreFromTrash(entries[0]!.step, 'Restore');
    expect(next.useEntities.getState().concepts.get(id)?.missed).toBe('From the first tab');
  });

  it('is told to other tabs like any other change, and none of them has to load everything again', async () => {
    const [a, b] = [await openApp(), await openApp({ on: 2 })];
    const reload = vi.spyOn(window.location, 'reload');
    a.addConcept('A mistake');
    a.undo();
    const { id } = a.addConcept('On purpose');
    await a.persistence.flush();
    a.addConcept('Another mistake');
    a.undo();
    await a.persistence.flush();
    await b.checkNow();
    expect([...b.useEntities.getState().concepts.keys()]).toEqual([id]);
    b.addConcept('Elsewhere');
    await b.persistence.flush();
    await a.checkNow();
    expect(a.useEntities.getState().concepts.size).toBe(2);
    expect(reload).not.toHaveBeenCalled();
  });

  it('can be deleted even if the server did not accept it', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Broken', { status: 'unknown' as never });
    expect(await app.persistence.flush()).toBe(false);
    act(app, (tx) => deleteConcepts(tx, [id]));
    expect(await app.persistence.flush()).toBe(true);
  });
});

describe('an edit that is overruled', () => {
  it('is in the history, also when two closed tabs had written into the same field', async () => {
    const a = await openApp();
    const { id } = a.addConcept('Cache');
    await a.persistence.flush();
    const b = await openApp();
    a.control.isOffline = b.control.isOffline = true;
    describeConcept(a, id, 'From the first tab');
    await new Promise((resolve) => setTimeout(resolve, 5));
    describeConcept(b, id, 'From the second tab');
    close(a, b);

    const next = await openApp();
    await next.persistence.flush();
    expect(next.useEntities.getState().concepts.get(id)?.missed).toBe('From the second tab');
    expect(await isKnown('From the first tab')).toBe(true);
  });

  it('is in the history, also when one closed tab had deleted what another one had written into', async () => {
    const [a, b] = [await openApp(), await openApp()];
    const { id } = a.addConcept('Cache');
    await a.persistence.flush();
    await b.checkNow();
    a.control.isOffline = b.control.isOffline = true;
    describeConcept(a, id, 'From the first tab');
    await new Promise((resolve) => setTimeout(resolve, 5));
    describeConcept(b, id, 'From the second tab');
    act(b, (tx) => deleteConcepts(tx, [id]));
    close(a, b);

    const next = await openApp();
    await next.persistence.flush();
    expect(await isKnown('From the first tab')).toBe(true);
    expect(await isKnown('From the second tab')).toBe(true);
  });

  it('is in the history together with another one of the same record', async () => {
    const a = await openApp();
    const concept = a.addConcept('Cache');
    await a.persistence.flush();
    const b = await openApp();
    a.control.isOffline = b.control.isOffline = true;
    describeConcept(a, concept.id, 'From the first tab');
    act(b, (tx) => updateConcepts(tx, [concept.id], { title: 'From the second tab' }));
    close(a, b);
    await editElsewhere(a, concept, { title: 'Later', missed: 'Later' });

    const next = await openApp();
    await next.persistence.flush();
    expect(await isKnown('From the first tab')).toBe(true);
    expect(await isKnown('From the second tab')).toBe(true);
    expect(next.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('waits when the server fails for some seconds', async () => {
    const app = await openApp();
    const concept = app.addConcept('Cache');
    await app.persistence.flush();
    app.control.isOffline = true;
    describeConcept(app, concept.id, 'Overruled');
    await editElsewhere(app, concept, { missed: 'Later' });
    app.control.isOffline = false;
    await app.checkNow();
    await runSql(
      "CREATE TRIGGER broken BEFORE UPDATE ON workspaces BEGIN SELECT RAISE(ABORT, 'disk I/O error'); END",
    );
    for (let attempt = 0; attempt < 5; attempt++) await app.persistence.flush();
    expect(app.useSaveStatus.getState()).toMatchObject({ phase: 'error', unsaved: 1 });
    await runSql('DROP TRIGGER broken');
    await app.persistence.flush();
    expect(app.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
    expect(await isKnown('Overruled')).toBe(true);
  });

  it('is in the history although the tab was closed before it got there', async () => {
    const app = await openApp();
    const concept = app.addConcept('Cache');
    await app.persistence.flush();
    app.control.isOffline = true;
    describeConcept(app, concept.id, 'Overruled');
    await editElsewhere(app, concept, { missed: 'Later' });
    app.control.isOffline = false;
    await app.checkNow();
    expect(app.persistence.pending()).toEqual([]);
    close(app);

    const next = await openApp();
    await next.persistence.flush();
    const history = await runSql("SELECT before FROM changes WHERE kind = 'lost'");
    expect(JSON.stringify(history)).toContain('Overruled');
  });
});

describe('no connection for hours after an answer got lost', () => {
  const loseAnswer = async (app: App) => {
    app.control.losesAnswers = true;
    await app.persistence.flush();
    Object.assign(app.control, { losesAnswers: false, isOffline: true });
  };
  const reconnect = async (app: App) => {
    for (let attempt = 0; attempt < 200; attempt++) await app.persistence.flush();
    app.control.isOffline = false;
    await app.persistence.flush();
  };

  it('does not double text that was written further', async () => {
    const app = await openApp();
    app.saveDocument('doc_1', markdownToBlocks('one'));
    await app.persistence.flush();
    const write = (text: string) => {
      const [block] = app.getCachedDocument('doc_1')!.blocks;
      app.saveDocument('doc_1', [{ ...block!, content: [{ type: 'text', text, styles: {} }] }]);
    };
    write('one two');
    await loseAnswer(app);
    write('one two three');
    await reconnect(app);
    expect(app.getCachedDocument('doc_1')!.plainText).toBe('one two three');
  });

  it('does not delete again what the user has brought back', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Kept');
    await app.persistence.flush();
    act(app, (tx) => deleteConcepts(tx, [id]));
    await loseAnswer(app);
    app.undo();
    await reconnect(app);
    expect(app.useEntities.getState().concepts.has(id)).toBe(true);
  });
});

describe('a deletion that waited in a closed tab', () => {
  it('is saved although others refer to the record by now', async () => {
    const a = await openApp();
    const topic = act(a, (tx) => createTopic(tx, { name: 'Redis' }));
    const concept = a.addConcept('Cache');
    await a.persistence.flush();
    a.control.isOffline = true;
    act(a, (tx) => deleteTopic(tx, topic.id));
    close(a);
    await saveElsewhere(a, {
      table: 'concepts',
      id: concept.id,
      value: { ...concept, topicIds: [topic.id] },
    });

    const next = await openApp();
    await next.persistence.flush();
    expect(next.useSaveStatus.getState()).toMatchObject({ phase: 'saved', refused: 0 });
    const { collections } = (await next.gateway.loadWorkspace())!;
    expect(collections.topics).toEqual([]);
    expect(collections.concepts).toMatchObject([{ id: concept.id, topicIds: [] }]);
  });
});

it('a question that is restored has the review that another computer had added', async () => {
  const a = await openApp();
  const { id } = a.addConcept('What is Redis?', { typeId: QUESTION_TYPE_ID });
  await a.persistence.flush();
  const b = await openApp({ on: 2 });
  a.control.isOffline = true;
  act(a, (tx) => deleteConcepts(tx, [id]));
  act(b, (tx) => recordResult(tx, id, 'good'));
  await b.persistence.flush();
  a.control.isOffline = false;
  await a.persistence.flush();

  const { entries } = await a.readTrash();
  expect(entries).toHaveLength(1);
  await a.restoreFromTrash(entries[0]!.step, 'Restore');
  const { concepts, practiceResults } = a.useEntities.getState();
  expect(practiceResults.size).toBe(1);
  expect(concepts.get(id)?.practiceCount).toBe(1);
});

it('a tab asks before it loses what was typed a moment ago', async () => {
  const app = await openApp();
  const { addWaitingInput } = await import('@/shared/lib/waiting-input');
  const leave = () =>
    app.place.events.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  const { id } = app.addConcept('Redis');
  await app.persistence.flush();
  app.control.isOffline = true;
  expect(leave()).toBe(true);
  app.place.computer.storage.limit(10);
  const field = {};
  addWaitingInput(field, () => describeConcept(app, id, 'Typed right before'));
  expect(leave()).toBe(false);
});

it('a text stays although this browser had no space for the concept that it belongs to', async () => {
  const app = await openApp();
  const { id } = app.addConcept('Redis', { missed: 'A long description. '.repeat(200) });
  await app.persistence.flush();
  app.control.isOffline = true;
  app.place.computer.storage.limit(2000);
  const documentId = app.createDocument(id, markdownToBlocks('Typed before the crash'));
  act(app, (tx) => updateConcepts(tx, [id], { documentId }));
  close(app);

  // The concept seems to have no text, so the first words that somebody writes about it create one.
  const next = await openApp();
  next.createDocument(id, markdownToBlocks('Typed afterwards'), []);
  await next.persistence.flush();
  const stored = await next.gateway.getContent('documents', documentId);
  expect(stored?.plainText).toContain('Typed before the crash');
  expect(stored?.plainText).toContain('Typed afterwards');
});

it('an image that is added while the next tab is opening is recovered together with its text', async () => {
  const [closing, opening] = [await openApp(), await openApp()];
  closing.control.isOffline = true;
  closing.addConcept('Before the picture');
  closing.persistence.secure();
  // The first tab still has its journal, so the other one waits a moment for it.
  const taking = opening.journal.takeAbandoned();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const url = closing.addAttachment(new File(['picture'], 'picture.png', { type: 'image/png' }));
  closing.saveDocument('doc_1', markdownToBlocks(`![A picture](${url})`));
  await vi.waitFor(() => expect(closing.persistence.secure()).toBe(true));
  closing.close();

  const [content] = (await taking).contents;
  expect(content!.changes.map(({ table }) => table)).toEqual(
    expect.arrayContaining(['documents', 'attachments']),
  );
});
