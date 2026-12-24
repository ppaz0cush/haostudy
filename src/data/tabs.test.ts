import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteConcepts,
  markdownToBlocks,
  updateConcepts,
  type Concept,
  type ConceptPatch,
} from '@/domain';
import { nextDatabase, openApp, resetBrowser } from './testing-tabs';

/**
 * Several tabs of the app on one database. Each has its own memory and learns about the others
 * only through messages, which arrive a little later. Nothing may get lost in between.
 */
type App = Awaited<ReturnType<typeof openApp>>;

beforeEach(resetBrowser);

const edit = (app: App, { id }: Concept, patch: ConceptPatch) =>
  app.transact({ label: 'Edit' }, (tx) => updateConcepts(tx, [id], patch));
const remove = (app: App, { id }: Concept) =>
  app.transact({ label: 'Delete' }, (tx) => deleteConcepts(tx, [id]));
const shown = (app: App, { id }: Concept) => app.useEntities.getState().concepts.get(id);
const stored = async (app: App, { id }: Concept) =>
  (await app.gateway.loadWorkspace())?.collections.concepts.find((concept) => concept.id === id);
const messagesArrive = () => new Promise((resolve) => setTimeout(resolve, 30));
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Two tabs that show the same concept, and the name of their database. */
async function openTwoTabs() {
  const name = nextDatabase();
  const a = await openApp(name);
  const redis = a.addConcept('Redis');
  await a.persistence.flush();
  const b = await openApp(name);
  return { name, a, b, redis };
}

describe('two tabs', () => {
  it('keep changes to different fields that are saved at the same moment', async () => {
    const { a, b, redis } = await openTwoTabs();
    edit(a, redis, { title: 'Redis 8' });
    edit(b, redis, { description: 'In-memory' });
    await Promise.all([a.persistence.flush(), b.persistence.flush()]);
    await messagesArrive();
    const both = { title: 'Redis 8', description: 'In-memory' };
    expect(await stored(a, redis)).toMatchObject(both);
    expect(shown(a, redis)).toMatchObject(both);
    expect(shown(b, redis)).toMatchObject(both);
  });

  it('do not bring back what the other one deleted', async () => {
    const { a, b, redis } = await openTwoTabs();
    a.control.fail = true;
    edit(a, redis, { title: 'Redis 8' });
    await a.persistence.flush();
    remove(b, redis);
    await b.persistence.flush();
    await messagesArrive();
    expect(shown(a, redis)).toBeUndefined();
    a.control.fail = false;
    await a.persistence.flush();
    expect(await stored(a, redis)).toBeUndefined();
    expect(a.useSaveStatus.getState().phase).toBe('saved');
  });

  it('do not delete what the other one has edited since', async () => {
    const { a, b, redis } = await openTwoTabs();
    a.control.fail = true;
    remove(a, redis);
    await a.persistence.flush();
    await tick();
    edit(b, redis, { title: 'Redis 8' });
    await b.persistence.flush();
    await messagesArrive();
    expect(shown(a, redis)?.title).toBe('Redis 8');
    a.control.fail = false;
    await a.persistence.flush();
    expect((await stored(a, redis))?.title).toBe('Redis 8');
  });

  it('ignore messages that are older than what they know', async () => {
    const { a, b, redis } = await openTwoTabs();
    edit(a, redis, { title: 'Newest' });
    await a.persistence.flush();
    await messagesArrive();
    b.applyRemoteChanges({
      revision: 1,
      changes: [{ table: 'concepts', id: redis.id, value: { ...redis, title: 'Late message' } }],
    });
    expect(shown(b, redis)?.title).toBe('Newest');
  });

  it('keep the text of both when they edit the same document', async () => {
    const { a, b } = await openTwoTabs();
    const text = (app: App) => app.getCachedDocument('doc_1')?.plainText.split('\n') ?? [];
    a.saveDocument('doc_1', markdownToBlocks('One\n\nTwo'));
    await a.persistence.flush();
    await b.loadDocument('doc_1');

    a.control.fail = true;
    a.saveDocument('doc_1', markdownToBlocks('One from A\n\nTwo'));
    await a.persistence.flush();
    b.saveDocument('doc_1', markdownToBlocks('One\n\nTwo from B'));
    await b.persistence.flush();
    await messagesArrive();
    expect(text(a)).toEqual(['One from A', 'Two from B']);
    a.control.fail = false;
    await a.persistence.flush();
    await messagesArrive();
    expect(text(b)).toEqual(['One from A', 'Two from B']);
  });

  it('share one document when both start writing about a concept', async () => {
    const { a, b, redis } = await openTwoTabs();
    const start = (app: App, text: string, prefix: string) => {
      const documentId = app.createDocument(redis.id, markdownToBlocks(text, prefix));
      edit(app, redis, { documentId });
      return documentId;
    };
    const documentId = start(a, 'From A', 'a');
    expect(start(b, 'From B', 'b')).toBe(documentId);
    await Promise.all([a.persistence.flush(), b.persistence.flush()]);
    const document = await a.gateway.getDocument(documentId);
    expect(document?.plainText.split('\n').toSorted()).toEqual(['From A', 'From B']);
  });
});

describe('replacing all data while another tab is open', () => {
  it('moves what the other tab has not saved to the previous data', async () => {
    const { name, a, b, redis } = await openTwoTabs();
    b.control.fail = true;
    edit(b, redis, { description: 'Not saved yet' });
    await b.persistence.flush();
    await a.replaceWorkspace(a.emptySnapshot());
    await messagesArrive();

    const next = await openApp(name);
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackPreviousWorkspace();
    expect((await stored(next, redis))?.description).toBe('Not saved yet');
  });

  it('refuses changes to the old data, even before the other tab knows about it', async () => {
    const { name, a, b, redis } = await openTwoTabs();
    edit(b, redis, { description: 'Too late' });
    // The database changes hands without a message, as when messages are delayed.
    await a.gateway.replaceAll(a.emptySnapshot());
    expect(await b.persistence.flush()).toBe(false);
    await vi.waitFor(() => expect(b.persistence.pending()).toEqual([]));

    const next = await openApp(name);
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackPreviousWorkspace();
    expect((await stored(next, redis))?.description).toBe('Too late');
  });

  it('does not replay old changes into the new data', async () => {
    const { name, a, b } = await openTwoTabs();
    b.control.fail = true;
    b.addConcept('From a closed tab');
    await b.persistence.flush();
    // Tab b is closed now; only its journal is left.
    await a.gateway.replaceAll(a.emptySnapshot());

    const next = await openApp(name);
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackPreviousWorkspace();
    const titles = (await next.gateway.loadWorkspace())?.collections.concepts.map((c) => c.title);
    expect(titles?.toSorted()).toEqual(['From a closed tab', 'Redis']);
  });
});

describe('closing a tab', () => {
  it('during a save loses neither the change being saved nor the one after it', async () => {
    const { name, a, redis } = await openTwoTabs();
    a.control.gate = new Promise(() => {});
    edit(a, redis, { title: 'Redis 8' });
    void a.persistence.flush();
    await tick();
    edit(a, redis, { description: 'In-memory' });
    const created = a.addConcept('Valkey');
    a.persistence.secure();

    const next = await openApp(name);
    expect(shown(next, redis)).toMatchObject({ title: 'Redis 8', description: 'In-memory' });
    expect(shown(next, created)?.title).toBe('Valkey');
  });

  it('keeps the recovery copy until the changes are safe somewhere else', async () => {
    const { name, a, redis } = await openTwoTabs();
    a.control.fail = true;
    edit(a, redis, { title: 'Redis 8' });
    await a.persistence.flush();
    const copies = () => Object.keys(localStorage).filter((key) => key.includes('unsaved'));
    const original = copies();
    expect(original).toHaveLength(1);

    // There is no space for a second copy.
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    const next = await openApp(name);
    expect(shown(next, redis)?.title).toBe('Redis 8');
    expect(copies()).toEqual(original);
    await next.persistence.flush();
    expect(copies()).toEqual([]);
    expect((await stored(next, redis))?.title).toBe('Redis 8');
    setItem.mockRestore();
  });
});

describe('cleaning up while another tab is open', () => {
  it('does not delete what the other tab could still bring back', async () => {
    const { a, b, redis } = await openTwoTabs();
    a.saveDocument('doc_1', markdownToBlocks('Important'));
    edit(a, redis, { documentId: 'doc_1' });
    await a.persistence.flush();
    await messagesArrive();
    remove(b, redis);
    await b.persistence.flush();
    await messagesArrive();

    const later = Date.now() + 2 * 60 * 60_000;
    const unused = await a.findUnusedContent(later);
    expect(unused.documentIds).toEqual(['doc_1']);
    // The user hesitates in the dialog and undoes the deletion in the other tab first.
    b.undo();
    await a.deleteUnusedContent(unused, later);
    expect(await a.gateway.getDocument('doc_1')).toBeDefined();

    // Afterwards nothing in the other tab can restore an owner whose document is gone.
    expect(b.undo()).toBeNull();
  });
});
