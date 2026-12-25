import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createQuestion,
  deleteConcepts,
  markdownToBlocks,
  recordReview,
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
const journals = () => Object.entries(localStorage as unknown as Record<string, string>);
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Messages take as long as the computer needs, so tests wait for what they lead to. */
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 4000, interval: 5 });
const everythingIsPutAside = (app: App) =>
  eventually(() => expect(app.persistence.pending()).toEqual([]));
/** For a message that must have no effect. */
const nextMessage = () =>
  new Promise<void>((resolve) => {
    const witness = new BroadcastChannel('haostudy');
    witness.onmessage = () => {
      witness.close();
      // The other tabs were told in the same moment.
      setTimeout(resolve, 5);
    };
  });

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
    const both = { title: 'Redis 8', description: 'In-memory' };
    expect(await stored(a, redis)).toMatchObject(both);
    await eventually(() => {
      expect(shown(a, redis)).toMatchObject(both);
      expect(shown(b, redis)).toMatchObject(both);
    });
  });

  it('do not bring back what the other one deleted', async () => {
    const { a, b, redis } = await openTwoTabs();
    a.control.fail = true;
    edit(a, redis, { title: 'Redis 8' });
    await a.persistence.flush();
    remove(b, redis);
    await b.persistence.flush();
    await eventually(() => expect(shown(a, redis)).toBeUndefined());
    a.control.fail = false;
    await a.persistence.flush();
    expect(await stored(a, redis)).toBeUndefined();
    expect(a.useSaveStatus.getState().phase).toBe('saved');
  });

  it('have nothing left to save when a failed change is about something the other one deleted', async () => {
    const { a, b, redis } = await openTwoTabs();
    let open = () => {};
    a.control.gate = new Promise((resolve) => (open = resolve));
    a.control.fail = true;
    edit(a, redis, { title: 'Redis 8' });
    const saving = a.persistence.flush();
    const message = nextMessage();
    remove(b, redis);
    await b.persistence.flush();
    await message;
    open();
    expect(await saving).toBe(true);
    expect(shown(a, redis)).toBeUndefined();
    expect(a.persistence.useStatus.getState()).toMatchObject({ phase: 'saved', error: null });
    expect(journals()).toEqual([]);
  });

  it('do not delete what the other one has edited since', async () => {
    const { a, b, redis } = await openTwoTabs();
    a.control.fail = true;
    remove(a, redis);
    await a.persistence.flush();
    await tick();
    edit(b, redis, { title: 'Redis 8' });
    await b.persistence.flush();
    await eventually(() => expect(shown(a, redis)?.title).toBe('Redis 8'));
    a.control.fail = false;
    await a.persistence.flush();
    expect((await stored(a, redis))?.title).toBe('Redis 8');
  });

  it('ignore messages that are older than what they know', async () => {
    const { a, b, redis } = await openTwoTabs();
    edit(a, redis, { title: 'Newest' });
    await a.persistence.flush();
    await eventually(() => expect(shown(b, redis)?.title).toBe('Newest'));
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
    await eventually(() => expect(text(a)).toEqual(['One from A', 'Two from B']));
    a.control.fail = false;
    await a.persistence.flush();
    await eventually(() => expect(text(b)).toEqual(['One from A', 'Two from B']));
  });

  it.each([5, 20, 60])(
    'do not repeat text when saving takes longer than writing (%i ms each way)',
    async (latency) => {
      const { a, b } = await openTwoTabs();
      a.saveDocument('doc_1', markdownToBlocks('A:\n\nB:'));
      await a.persistence.flush();
      await b.loadDocument('doc_1');
      const text = (app: App) => app.getCachedDocument('doc_1')?.plainText.split('\n') ?? [];
      const write = (app: App, start: string, word: string) => {
        const blocks = app.getCachedDocument('doc_1')!.blocks.map((block) => {
          const [first] = block.content as { type: 'text'; text: string; styles: object }[];
          if (!first?.text.startsWith(start)) return block;
          return { ...block, content: [{ ...first, text: `${first.text} ${word}` }] };
        });
        app.saveDocument('doc_1', blocks);
        void app.persistence.flush();
      };
      const words = Array.from({ length: 15 }, (_, index) => String(index));
      for (const app of [a, b]) app.control.latency = latency;
      for (const word of words) {
        write(a, 'A:', word);
        await tick();
        write(b, 'B:', word);
        await tick();
      }
      const all = [`A: ${words.join(' ')}`, `B: ${words.join(' ')}`];
      await eventually(() => {
        expect(text(a)).toEqual(all);
        expect(text(b)).toEqual(all);
      });
      for (const app of [a, b]) expect(await app.persistence.flush()).toBe(true);
      const document = await a.gateway.getContent('documents', 'doc_1');
      expect(document?.plainText.split('\n')).toEqual(all);
    },
  );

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
    const document = await a.gateway.getContent('documents', documentId);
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
    await everythingIsPutAside(b);

    const next = await openApp(name);
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackLatest();
    expect((await stored(next, redis))?.description).toBe('Not saved yet');
  });

  it('refuses changes to the old data, even before the other tab knows about it', async () => {
    const { name, a, b, redis } = await openTwoTabs();
    edit(b, redis, { description: 'Too late' });
    // The database changes hands without a message, as when messages are delayed.
    await a.gateway.replaceAll(a.emptySnapshot());
    expect(await b.persistence.flush()).toBe(false);
    await everythingIsPutAside(b);

    const next = await openApp(name);
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackLatest();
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
    await next.bringBackLatest();
    const titles = (await next.gateway.loadWorkspace())?.collections.concepts.map((c) => c.title);
    expect(titles?.toSorted()).toEqual(['From a closed tab', 'Redis']);
  });
});

describe('changes that no longer fit to the data in the database', () => {
  it('survive messages about the new data that arrive before the replacement is known', async () => {
    const { name, a, b, redis } = await openTwoTabs();
    b.control.fail = true;
    edit(b, redis, { title: 'Draft' });
    await tick();
    const backup = a.emptySnapshot({ concepts: [redis] });
    await a.gateway.replaceAll(backup);
    const c = await openApp(name);
    const delivered = nextMessage();
    edit(c, redis, { title: 'Later title' });
    await c.persistence.flush();
    await delivered;
    expect(b.persistence.pending()).toMatchObject([{ value: { title: 'Draft' } }]);
    expect(shown(b, redis)?.title).toBe('Draft');
  });

  it('are added to their data even when it was replaced twice since', async () => {
    const { name, a, b } = await openTwoTabs();
    b.control.fail = true;
    b.addConcept('From long ago');
    await b.persistence.flush();
    await a.gateway.replaceAll(a.emptySnapshot());
    await a.gateway.replaceAll(a.emptySnapshot());
    const next = await openApp(name);
    expect(JSON.stringify(journals())).not.toContain('From long ago');
    await next.bringBackWorkspace(next.useKeptWorkspaces.getState().kept[1]!.id);
    const titles = (await next.gateway.loadWorkspace())?.collections.concepts.map((c) => c.title);
    expect(titles?.toSorted()).toEqual(['From long ago', 'Redis']);
  });

  it('stay in the journal when their data is not kept any more', async () => {
    const { name, a, b } = await openTwoTabs();
    b.control.fail = true;
    b.addConcept('From long ago');
    await b.persistence.flush();
    await a.gateway.replaceAll(a.emptySnapshot());
    const [kept] = (await a.gateway.loadWorkspace())!.kept;
    await a.gateway.deleteKept(kept!.id);
    await openApp(name);
    expect(JSON.stringify(journals())).toContain('From long ago');
  });

  it('are recovered when their data was replaced and brought back in the meantime', async () => {
    const { name, a, b, redis } = await openTwoTabs();
    b.control.fail = true;
    edit(b, redis, { description: 'Draft' });
    await b.persistence.flush();
    await a.gateway.replaceAll(a.emptySnapshot());
    const [kept] = (await a.gateway.loadWorkspace())!.kept;
    await a.gateway.bringBack(kept!.id);
    const next = await openApp(name);
    expect(shown(next, redis)?.description).toBe('Draft');
  });

  it('are saved after a replacement has failed', async () => {
    const { a, redis } = await openTwoTabs();
    a.control.fail = true;
    edit(a, redis, { title: 'Draft' });
    await a.persistence.flush();
    a.control.fail = false;
    // Replacing fails at its last step, after the new data has been written.
    const original = IDBObjectStore.prototype.put;
    const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      record: { key?: string },
    ) {
      if (record.key === 'workspace') throw new Error('disk full');
      return original.call(this, record);
    });
    await expect(a.replaceWorkspace(a.emptySnapshot())).rejects.toThrow();
    put.mockRestore();
    expect(await a.persistence.flush()).toBe(true);
    expect((await stored(a, redis))?.title).toBe('Draft');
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

  it('keeps the recovery copy until every recovered change is stored', async () => {
    const { name, a, redis } = await openTwoTabs();
    a.control.fail = true;
    edit(a, redis, { title: 'Redis 8' });
    a.saveDocument('doc_1', markdownToBlocks('Unsaved note'));
    await a.persistence.flush();
    const copies = () => Object.keys(localStorage).filter((key) => key.includes('unsaved'));

    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    const next = await openApp(name, { fail: true });
    const [concept, document] = next.persistence.pending();
    expect(document?.table).toBe('documents');
    // Only the first change makes it into the database.
    next.persistence.drop('documents', 'doc_1');
    next.control.fail = false;
    const flushing = next.persistence.flush();
    next.persistence.enqueue([document!]);
    await flushing;
    expect((await stored(next, redis))?.title).toBe(
      (concept?.value as unknown as Concept | undefined)?.title,
    );
    expect(copies()).toHaveLength(1);
    await next.persistence.flush();
    expect(copies()).toEqual([]);
    setItem.mockRestore();
  });

  it('keeps text of another tab that a save had already combined with its own', async () => {
    const { name, a, b } = await openTwoTabs();
    a.saveDocument('doc_1', markdownToBlocks('One\n\nTwo'));
    await a.persistence.flush();
    await b.loadDocument('doc_1');
    let openGate = () => {};
    a.control.gate = new Promise((resolve) => (openGate = resolve));
    b.saveDocument('doc_1', markdownToBlocks('One\n\nTwo from B'));
    await tick();
    a.saveDocument('doc_1', markdownToBlocks('One from A\n\nTwo'));
    const flushing = a.persistence.flush();
    a.saveDocument('doc_1', markdownToBlocks('One from A, longer\n\nTwo'));
    await b.persistence.flush();
    // The page closes here: its journal does not know what the running save has stored.
    a.persistence.secure();
    const journaled = journals();
    openGate();
    await flushing;
    for (const [key, value] of journaled) localStorage.setItem(key, value);

    const next = await openApp(name);
    await next.loadDocument('doc_1');
    const text = next.getCachedDocument('doc_1')?.plainText;
    expect(text).toContain('Two from B');
    expect(text).toContain('One from A, longer');
  });

  it('does not count a review twice that was stored before the journal was cleared', async () => {
    const { name, a } = await openTwoTabs();
    const question = a.transact({ label: 'Add' }, (tx) => createQuestion(tx, { title: 'Why?' }));
    await a.persistence.flush();
    const current = (app: App) => app.useEntities.getState().questions.get(question.id);
    a.transact({ label: 'Rate' }, (tx) => recordReview(tx, question.id, 2));
    a.persistence.secure();
    const journaled = journals();
    await a.persistence.flush();
    const b = await openApp(name);
    b.transact({ label: 'Rate' }, (tx) => recordReview(tx, question.id, 4));
    await b.persistence.flush();
    for (const [key, value] of journaled) localStorage.setItem(key, value);

    const next = await openApp(name);
    expect(current(next)).toMatchObject({ reviewCount: 2, confidence: 4 });
    await next.persistence.flush();
    const saved = (await next.gateway.loadWorkspace())?.collections.questions;
    expect(saved).toMatchObject([{ reviewCount: 2, confidence: 4 }]);
  });

  it('take back their own review only, even when both gave the same rating', async () => {
    const name = nextDatabase();
    const a = await openApp(name);
    const { id } = a.transact({ label: 'Add' }, (tx) => createQuestion(tx, { title: 'Why?' }));
    await a.persistence.flush();
    const b = await openApp(name);
    const question = () => a.useEntities.getState().questions.get(id);
    a.transact({ label: 'Rate' }, (tx) => recordReview(tx, id, 4));
    await a.persistence.flush();
    await eventually(() => expect(b.useEntities.getState().questionReviews.size).toBe(1));
    b.transact({ label: 'Rate' }, (tx) => recordReview(tx, id, 4));
    await b.persistence.flush();
    await eventually(() => expect(question()?.reviewCount).toBe(2));

    a.undo();
    const [review] = [...a.useEntities.getState().questionReviews.values()];
    expect(question()).toMatchObject({
      confidence: 4,
      reviewCount: 1,
      lastReviewedAt: review?.reviewedAt,
    });
  });
});

describe('cleaning up', () => {
  it('is refused while another tab could still bring back the owner of a document', async () => {
    const { a, b, redis } = await openTwoTabs();
    a.saveDocument('doc_1', markdownToBlocks('Important'));
    edit(a, redis, { documentId: 'doc_1' });
    await a.persistence.flush();
    await eventually(() => expect(shown(b, redis)?.documentId).toBe('doc_1'));
    remove(b, redis);
    await b.persistence.flush();
    await eventually(() => expect(shown(a, redis)).toBeUndefined());

    const later = Date.now() + 2 * 60 * 60_000;
    const unused = await a.findUnusedContent(later);
    expect(unused.documentIds).toEqual(['doc_1']);
    b.control.fail = true;
    b.undo();
    await b.persistence.flush();
    expect(await a.deleteUnusedContent(unused, later)).toBe(false);
    expect(await a.gateway.getContent('documents', 'doc_1')).toBeDefined();
  });

  it('is refused while a closed tab has left changes that are not recovered yet', async () => {
    const { a, b } = await openTwoTabs();
    b.control.fail = true;
    b.addConcept('Not saved yet');
    await b.persistence.flush();
    vi.stubGlobal('navigator', {
      locks: { query: async () => ({ held: [{ name: 'haostudy-tab' }] }) },
    });
    const nothing = { documentIds: [], drawingIds: [], attachmentIds: [] };
    expect(await a.deleteUnusedContent(nothing)).toBe(false);
  });
});
