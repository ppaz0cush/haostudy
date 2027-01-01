import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentSchemaVersion } from '@/contract';
import {
  createConcept,
  createTopic,
  deleteConcepts,
  deleteTopic,
  markdownToBlocks,
  QUESTION_TYPE_ID,
  recordResult,
  updateConcepts,
  type Concept,
  type ConceptPatch,
  type PracticeResult,
  type Rating,
} from '@/domain';
import { runSql } from './testing-server';
import { openApp, resetBrowser, saveElsewhere, type App } from './testing-tabs';

/**
 * Several tabs and computers that work on the same data. Each has its own memory and learns about the others
 * only through messages and by asking the server, which takes a moment. Nothing may get lost in between.
 */
beforeEach(resetBrowser);

const edit = (app: App, { id }: Concept, patch: ConceptPatch) =>
  app.transact({ label: 'Edit' }, (tx) => updateConcepts(tx, [id], patch));
const remove = (app: App, { id }: Concept) =>
  app.transact({ label: 'Delete' }, (tx) => deleteConcepts(tx, [id]));
const shown = (app: App, { id }: Concept) => app.useEntities.getState().concepts.get(id);
const collections = async (app: App) => (await app.gateway.loadWorkspace())!.collections;
const stored = async (app: App, { id }: Concept) =>
  (await collections(app)).concepts.find((concept) => concept.id === id);
const lines = (app: App, id = 'doc_1') => app.getCachedDocument(id)?.plainText.split('\n') ?? [];
const storedLines = async (app: App, id = 'doc_1') =>
  (await app.gateway.getContent('documents', id))?.plainText.split('\n');
const write = (app: App, markdown: string, id = 'doc_1') =>
  app.saveDocument(id, markdownToBlocks(markdown));
const journals = () =>
  Object.entries(localStorage as unknown as Record<string, string>).filter(([key]) =>
    key.startsWith('haostudy:changes:'),
  );
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

/** Messages take as long as the computer needs, so tests wait for what they lead to. */
const eventually = (check: () => void) => vi.waitFor(check, { timeout: 8000, interval: 5 });

/** Two tabs that show the same concept. */
async function openTwoTabs({ on = 1 } = {}) {
  const a = await openApp();
  const redis = a.addConcept('Redis');
  await a.persistence.flush();
  const b = await openApp({ on });
  return { a, b, redis };
}

describe('two tabs', () => {
  it('show at once what the other one has saved', async () => {
    const { a, b, redis } = await openTwoTabs();
    edit(a, redis, { title: 'Redis 8' });
    await a.persistence.flush();
    await eventually(() => expect(shown(b, redis)?.title).toBe('Redis 8'));
  });

  it('keep changes to different fields that are saved at the same moment', async () => {
    const { a, b, redis } = await openTwoTabs();
    edit(a, redis, { title: 'Redis 8' });
    edit(b, redis, { missed: 'In-memory' });
    await Promise.all([a.persistence.flush(), b.persistence.flush()]);
    const both = { title: 'Redis 8', missed: 'In-memory' };
    expect(await stored(a, redis)).toMatchObject(both);
    await eventually(() => {
      expect(shown(a, redis)).toMatchObject(both);
      expect(shown(b, redis)).toMatchObject(both);
    });
  });

  it('notice that they have missed what another computer has saved in between', async () => {
    const { a, b, redis } = await openTwoTabs();
    const value = { ...redis, missed: 'In-memory', updatedAt: new Date().toISOString() };
    await saveElsewhere(a, { table: 'concepts', id: redis.id, value });
    // Only one of them has asked, and only what it saves itself is told to the other one.
    await a.checkNow();
    const kafka = a.addConcept('Kafka');
    await a.persistence.flush();
    await eventually(() => expect(shown(b, kafka)?.title).toBe('Kafka'));
    expect(shown(b, redis)?.missed).toBe('In-memory');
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
    expect(a.useSaveStatus.getState()).toMatchObject({ phase: 'saved', error: null });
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

  it('keep the text of both when they edit the same document', async () => {
    const { a, b } = await openTwoTabs();
    write(a, 'One\n\nTwo');
    await a.persistence.flush();
    await b.loadDocument('doc_1');

    a.control.fail = true;
    write(a, 'One from A\n\nTwo');
    await a.persistence.flush();
    write(b, 'One\n\nTwo from B');
    await b.persistence.flush();
    await eventually(() => expect(lines(a)).toEqual(['One from A', 'Two from B']));
    a.control.fail = false;
    await a.persistence.flush();
    await eventually(() => expect(lines(b)).toEqual(['One from A', 'Two from B']));
  });

  it.each([5, 20, 60])(
    'do not repeat text when saving takes longer than writing (%i ms each way)',
    async (latency) => {
      const { a, b } = await openTwoTabs();
      write(a, 'A:\n\nB:');
      await a.persistence.flush();
      await b.loadDocument('doc_1');
      const append = (app: App, start: string, word: string) => {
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
        append(a, 'A:', word);
        await tick();
        append(b, 'B:', word);
        await tick();
      }
      const all = [`A: ${words.join(' ')}`, `B: ${words.join(' ')}`];
      await eventually(() => {
        expect(lines(a)).toEqual(all);
        expect(lines(b)).toEqual(all);
      });
      for (const app of [a, b]) expect(await app.persistence.flush()).toBe(true);
      expect(await storedLines(a)).toEqual(all);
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
    expect((await storedLines(a, documentId))?.toSorted()).toEqual(['From A', 'From B']);
  });

  it('do not overwrite a document that they have never seen', async () => {
    const { a, b } = await openTwoTabs();
    write(b, 'From B');
    await b.persistence.flush();
    // This tab knows that it exists, but could not load it, and the user starts typing.
    await eventually(() => expect(a.currentPosition()).toEqual(b.currentPosition()));
    a.saveDocument('doc_1', markdownToBlocks('From A', 'a'));
    expect(await a.persistence.flush()).toBe(true);
    expect((await storedLines(a))?.toSorted()).toEqual(['From A', 'From B']);
    expect(lines(a).toSorted()).toEqual(['From A', 'From B']);
  });

  it('take back their own result only, even when both gave the same rating', async () => {
    const a = await openApp();
    const { id } = a.transact({ label: 'Add' }, (tx) =>
      createConcept(tx, { typeId: QUESTION_TYPE_ID, title: 'Why?' }),
    );
    await a.persistence.flush();
    const b = await openApp();
    const concept = () => a.useEntities.getState().concepts.get(id);
    a.transact({ label: 'Rate' }, (tx) => recordResult(tx, id, 'good'));
    await a.persistence.flush();
    await eventually(() => expect(b.useEntities.getState().practiceResults.size).toBe(1));
    b.transact({ label: 'Rate' }, (tx) => recordResult(tx, id, 'good'));
    await b.persistence.flush();
    await eventually(() => expect(concept()?.practiceCount).toBe(2));

    a.undo();
    const [review] = [...a.useEntities.getState().practiceResults.values()];
    expect(concept()).toMatchObject({
      lastResult: 'good',
      practiceCount: 1,
      practicedAt: review?.practicedAt,
    });
  });
});

describe('two computers', () => {
  it('see what the other one has saved as soon as they ask', async () => {
    const { a, b, redis } = await openTwoTabs({ on: 2 });
    write(a, 'Written at home');
    edit(a, redis, { title: 'Redis 8', documentId: 'doc_1' });
    await a.persistence.flush();
    expect(shown(b, redis)?.title).toBe('Redis');
    await b.checkNow();
    expect(shown(b, redis)).toMatchObject({ title: 'Redis 8', documentId: 'doc_1' });
    await b.loadDocument('doc_1');
    expect(lines(b)).toEqual(['Written at home']);
  });

  it('merge a document that is open, and one that has unsaved changes', async () => {
    const { a, b } = await openTwoTabs({ on: 2 });
    for (const id of ['doc_1', 'doc_2']) write(a, 'One\n\nTwo', id);
    await a.persistence.flush();
    for (const id of ['doc_1', 'doc_2']) await b.loadDocument(id);
    for (const id of ['doc_1', 'doc_2']) write(a, 'One from A\n\nTwo', id);
    await a.persistence.flush();
    write(b, 'One\n\nTwo from B', 'doc_2');
    await b.persistence.flush();
    expect(lines(b, 'doc_1')).toEqual(['One from A', 'Two']);
    expect(lines(b, 'doc_2')).toEqual(['One from A', 'Two from B']);
    expect(await storedLines(b, 'doc_2')).toEqual(['One from A', 'Two from B']);
  });

  it('do not claim to know a change that could not be loaded', async () => {
    const { a, b } = await openTwoTabs({ on: 2 });
    write(a, 'One\n\nTwo');
    await a.persistence.flush();
    await b.loadDocument('doc_1');
    write(a, 'One from A\n\nTwo');
    await a.persistence.flush();
    const position = b.currentPosition();
    const lookUp = vi.spyOn(b.disturbed, 'findRecords').mockRejectedValue(new Error('offline'));
    await b.checkNow();
    expect(b.currentPosition()).toEqual(position);
    expect(lines(b)).toEqual(['One', 'Two']);
    lookUp.mockRestore();
    write(b, 'One\n\nTwo from B');
    expect(await b.persistence.flush()).toBe(true);
    expect(await storedLines(b)).toEqual(['One from A', 'Two from B']);
  });

  it('keep an edit in the history that a later one overruled', async () => {
    const { a, b, redis } = await openTwoTabs({ on: 2 });
    a.control.fail = true;
    edit(a, redis, { title: 'Typed on the train' });
    await a.persistence.flush();
    await tick();
    edit(b, redis, { title: 'Typed at home' });
    await b.persistence.flush();
    a.control.fail = false;
    await a.persistence.flush();
    expect(shown(a, redis)?.title).toBe('Typed at home');
    const lost = await runSql("SELECT before FROM changes WHERE kind = 'lost'");
    expect(lost).toHaveLength(1);
    expect(JSON.parse(lost[0]!.before as string)).toMatchObject({
      id: redis.id,
      title: 'Typed on the train',
    });
  });

  it('give a concept to a topic while the other one deletes the topic', async () => {
    const { a, b, redis } = await openTwoTabs({ on: 2 });
    const topic = a.transact({ label: 'Add' }, (tx) => createTopic(tx, { name: 'Databases' }));
    await a.persistence.flush();
    await b.checkNow();
    a.transact({ label: 'Delete' }, (tx) => deleteTopic(tx, topic.id));
    await a.persistence.flush();
    edit(b, redis, { topicIds: [topic.id], missed: 'Fast' });
    expect(await b.persistence.flush()).toBe(true);
    expect(await stored(b, redis)).toMatchObject({ topicIds: [], missed: 'Fast' });
    expect(shown(b, redis)).toMatchObject({ topicIds: [], missed: 'Fast' });
  });

  it('delete a topic to which the other one has just given a concept', async () => {
    const { a, b, redis } = await openTwoTabs({ on: 2 });
    const topic = a.transact({ label: 'Add' }, (tx) => createTopic(tx, { name: 'Databases' }));
    await a.persistence.flush();
    await b.checkNow();
    edit(a, redis, { topicIds: [topic.id] });
    await a.persistence.flush();
    b.transact({ label: 'Delete' }, (tx) => deleteTopic(tx, topic.id));
    expect(await b.persistence.flush()).toBe(true);
    const { topics, concepts } = await collections(b);
    expect(topics).toEqual([]);
    expect(concepts).toMatchObject([{ topicIds: [] }]);
  });
});

describe('an answer that gets lost', () => {
  /** Saves, but does not learn about it. */
  async function saveWithoutAnswer(app: App): Promise<void> {
    app.control.losesAnswers = true;
    expect(await app.persistence.flush()).toBe(false);
    app.control.losesAnswers = false;
  }

  it('does not double text that was written further', async () => {
    const { a } = await openTwoTabs();
    write(a, 'Hello');
    await a.persistence.flush();
    write(a, 'Hello world');
    await saveWithoutAnswer(a);
    write(a, 'Hello world, how are you?');
    expect(await a.persistence.flush()).toBe(true);
    expect(await storedLines(a)).toEqual(['Hello world, how are you?']);
    expect(lines(a)).toEqual(['Hello world, how are you?']);
  });

  it('does not bring back what was deleted meanwhile, or the other way round', async () => {
    const { a, redis } = await openTwoTabs();
    const created = a.addConcept('Valkey');
    await saveWithoutAnswer(a);
    remove(a, created);
    expect(await a.persistence.flush()).toBe(true);
    expect(await stored(a, created)).toBeUndefined();

    remove(a, redis);
    await saveWithoutAnswer(a);
    a.undo();
    expect(await a.persistence.flush()).toBe(true);
    expect((await stored(a, redis))?.title).toBe('Redis');
    expect(shown(a, redis)?.title).toBe('Redis');
  });

  it('does not double text when the page is closed before it is repeated', async () => {
    const { a } = await openTwoTabs();
    write(a, 'Hello');
    await a.persistence.flush();
    write(a, 'Hello world');
    await saveWithoutAnswer(a);
    write(a, 'Hello world, how are you?');
    a.persistence.secure();
    a.close();
    const next = await openApp();
    await next.loadDocument('doc_1');
    expect(lines(next)).toEqual(['Hello world, how are you?']);
    expect(await next.persistence.flush()).toBe(true);
    expect(await storedLines(next)).toEqual(['Hello world, how are you?']);
  });

  it('does not double text when the page is reloaded while the server is still saving', async () => {
    const { a, redis } = await openTwoTabs();
    write(a, 'Hello');
    edit(a, redis, { documentId: 'doc_1' });
    await a.persistence.flush();
    let arrive = () => {};
    a.control.gate = new Promise<void>((resolve) => (arrive = resolve));
    write(a, 'Hello world');
    void a.persistence.flush();
    await tick();
    a.persistence.secure();
    // Only the tab ends. Its request is on the way.
    const { gate } = a.control;
    a.close();
    a.control.isOffline = false;
    const next = await openApp();
    await next.loadDocument('doc_1');
    expect(lines(next)).toEqual(['Hello world']);
    arrive();
    await gate;
    await vi.waitFor(async () => expect(await storedLines(next)).toEqual(['Hello world']));
    write(next, 'Hello world, how are you?');
    expect(await next.persistence.flush()).toBe(true);
    expect(await storedLines(next)).toEqual(['Hello world, how are you?']);
  });

  it('does not count a result twice', async () => {
    const { a } = await openTwoTabs();
    const { id } = a.transact({ label: 'Add' }, (tx) =>
      createConcept(tx, { typeId: QUESTION_TYPE_ID, title: 'Why?' }),
    );
    await a.persistence.flush();
    a.transact({ label: 'Rate' }, (tx) => recordResult(tx, id, 'no'));
    await saveWithoutAnswer(a);
    const other = await openApp({ on: 2 });
    other.transact({ label: 'Rate' }, (tx) => recordResult(tx, id, 'good'));
    await other.persistence.flush();
    a.transact({ label: 'Rate' }, (tx) => recordResult(tx, id, 'partly'));
    expect(await a.persistence.flush()).toBe(true);
    const { concepts, practiceResults } = await collections(a);
    expect(practiceResults).toHaveLength(3);
    expect(concepts.find((one) => one.id === id)).toMatchObject({
      practiceCount: 3,
      lastResult: 'partly',
    });
  });

  it('counts the results that exist after taking back a rating, or bringing it back', async () => {
    const { a } = await openTwoTabs();
    const { id } = a.transact({ label: 'Add' }, (tx) =>
      createConcept(tx, { typeId: QUESTION_TYPE_ID, title: 'Why?' }),
    );
    await a.persistence.flush();
    const other = await openApp({ on: 2 });
    const rateElsewhere = async () => {
      await other.checkNow();
      other.transact({ label: 'Rate' }, (tx) => recordResult(tx, id, 'good'));
      await other.persistence.flush();
    };
    const expectResults = async (count: number) => {
      expect(await a.persistence.flush()).toBe(true);
      const { concepts, practiceResults } = await collections(a);
      expect(practiceResults).toHaveLength(count);
      expect(concepts.find((one) => one.id === id)?.practiceCount).toBe(count);
      expect(a.useEntities.getState().concepts.get(id)?.practiceCount).toBe(count);
    };
    a.transact({ label: 'Rate' }, (tx) => recordResult(tx, id, 'no'));
    await saveWithoutAnswer(a);
    await rateElsewhere();
    a.undo();
    await expectResults(1);

    a.redo();
    await a.persistence.flush();
    a.undo();
    await saveWithoutAnswer(a);
    await rateElsewhere();
    a.redo();
    await expectResults(3);
  });
});

describe('a database that was set back to an earlier state', () => {
  it('gets back what this tab has not saved yet, and the page is loaded again', async () => {
    const { a, redis } = await openTwoTabs();
    const reload = vi.spyOn(window.location, 'reload');
    // As after restoring the database: the server does not know the latest batches any more.
    await runSql("UPDATE workspaces SET revision = 1, head = 'restored', log_head = 'restored'");
    await runSql('DELETE FROM changes');
    edit(a, redis, { title: 'Redis 8' });
    expect(await a.persistence.flush()).toBe(false);
    expect(reload).toHaveBeenCalled();
    a.close();
    const next = await openApp();
    expect(shown(next, redis)?.title).toBe('Redis 8');
    await next.persistence.flush();
    expect((await stored(next, redis))?.title).toBe('Redis 8');
  });

  it('does not load the page again while this browser has no space for what is not saved', async () => {
    const { a, b, redis } = await openTwoTabs();
    b.close();
    const reload = vi.spyOn(window.location, 'reload');
    await runSql("UPDATE workspaces SET revision = 1, head = 'restored', log_head = 'restored'");
    await runSql('DELETE FROM changes');
    a.place.computer.storage.limit(10);
    edit(a, redis, { title: 'Redis 8' });
    expect(await a.persistence.flush()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    expect(shown(a, redis)?.title).toBe('Redis 8');
    expect(a.useSaveStatus.getState()).toMatchObject({ phase: 'error', unsaved: 1 });
    expect(a.useSaveStatus.getState().error).toContain('no space');
  });
});

describe('a change that the server does not accept', () => {
  it('stays, and does not keep the others from being saved', async () => {
    const { a, redis } = await openTwoTabs();
    write(a, `Too much: ${'x'.repeat(2_000_000)}`);
    edit(a, redis, { title: 'Redis 8' });
    const added = a.addConcept('Valkey');
    expect(await a.persistence.flush()).toBe(false);
    expect((await stored(a, redis))?.title).toBe('Redis 8');
    expect((await stored(a, added))?.title).toBe('Valkey');
    expect(a.useSaveStatus.getState()).toMatchObject({ phase: 'error', refused: 1, unsaved: 1 });
    expect(a.useSaveStatus.getState().error).toContain('1.9 MB');
    expect(a.persistence.isRefused('documents', 'doc_1')).toBe(true);
    // Further changes are saved, and the text is, too, once it is short enough.
    edit(a, redis, { title: 'Redis 9' });
    await a.persistence.flush();
    expect((await stored(a, redis))?.title).toBe('Redis 9');
    write(a, 'Short');
    expect(await a.persistence.flush()).toBe(true);
    expect(await storedLines(a)).toEqual(['Short']);
  });

  it('is found among many others when the server can only say that something is wrong', async () => {
    const { a } = await openTwoTabs();
    const added = Array.from({ length: 20 }, (_, index) => a.addConcept(`Concept ${index}`));
    const at = '2026-01-01T00:00:00.000Z';
    const orphan: PracticeResult = {
      id: 'res_1',
      conceptId: 'cpt_missing',
      practicedAt: at,
      rating: 'partly',
      previousRating: null,
      createdAt: at,
      updatedAt: at,
    };
    a.persistence.enqueue([{ table: 'practiceResults', id: 'res_1', value: orphan }]);
    expect(await a.persistence.flush()).toBe(false);
    const { concepts } = await collections(a);
    expect(concepts).toHaveLength(added.length + 1);
    expect(a.persistence.pending()).toMatchObject([{ id: 'res_1' }]);
  });

  it('is repaired when it refers to a document that was deleted for good', async () => {
    const { a, b, redis } = await openTwoTabs();
    write(a, 'Important');
    edit(a, redis, { documentId: 'doc_1' });
    await a.persistence.flush();
    remove(a, redis);
    await a.persistence.flush();
    await eventually(() => expect(shown(b, redis)).toBeUndefined());
    await saveElsewhere(b, { table: 'documents', id: 'doc_1', value: null });
    a.undo();
    expect(await a.persistence.flush()).toBe(true);
    expect(await stored(a, redis)).toMatchObject({ title: 'Redis', documentId: null });
    expect(shown(a, redis)?.documentId).toBeNull();
  });

  it('keeps its text when it is refused for another reason', async () => {
    const { a, redis } = await openTwoTabs();
    write(a, 'Important');
    edit(a, redis, { documentId: 'doc_1' });
    await a.persistence.flush();
    edit(a, redis, { topicIds: ['top_missing'] });
    expect(await a.persistence.flush()).toBe(false);
    expect(shown(a, redis)?.documentId).toBe('doc_1');
    edit(a, redis, { topicIds: [] });
    expect(await a.persistence.flush()).toBe(true);
    expect((await stored(a, redis))?.documentId).toBe('doc_1');
  });
});

describe('replacing all data while another tab is open', () => {
  const everythingIsPutAside = (app: App) =>
    eventually(() => expect(app.persistence.pending()).toEqual([]));

  it('moves what the other tab has not saved to the previous data', async () => {
    const { a, b, redis } = await openTwoTabs();
    b.control.fail = true;
    edit(b, redis, { missed: 'Not saved yet' });
    await b.persistence.flush();
    b.control.fail = false;
    await a.replaceWorkspace(a.emptySnapshot());
    await everythingIsPutAside(b);

    const next = await openApp();
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackLatest();
    expect((await stored(next, redis))?.missed).toBe('Not saved yet');
  });

  it('refuses changes to the old data, even before the other tab knows about it', async () => {
    const { a, b, redis } = await openTwoTabs();
    edit(b, redis, { missed: 'Too late' });
    // Without a message, as when it was done on another computer.
    await a.gateway.replaceAll(a.emptySnapshot());
    expect(await b.persistence.flush()).toBe(false);
    await everythingIsPutAside(b);

    const next = await openApp();
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackLatest();
    expect((await stored(next, redis))?.missed).toBe('Too late');
  });

  it('does not replay old changes into the new data', async () => {
    const { a, b } = await openTwoTabs();
    b.control.fail = true;
    b.addConcept('From a closed tab');
    await b.persistence.flush();
    b.close();
    await a.gateway.replaceAll(a.emptySnapshot());

    const next = await openApp();
    expect(next.useEntities.getState().concepts.size).toBe(0);
    await next.bringBackLatest();
    const last = await openApp();
    await last.persistence.flush();
    const titles = (await collections(last)).concepts.map(({ title }) => title);
    expect(titles.toSorted()).toEqual(['From a closed tab', 'Redis']);
    expect(journals()).toEqual([]);
  });

  it('adds changes to their data even when it was replaced twice since', async () => {
    const { a, b } = await openTwoTabs();
    b.control.fail = true;
    b.addConcept('From long ago');
    await b.persistence.flush();
    b.close();
    await a.gateway.replaceAll(a.emptySnapshot());
    await a.gateway.replaceAll(a.emptySnapshot());
    const next = await openApp();
    await next.bringBackWorkspace(next.useKeptWorkspaces.getState().kept[1]!.id);
    const last = await openApp();
    await last.persistence.flush();
    const titles = (await collections(last)).concepts.map(({ title }) => title);
    expect(titles.toSorted()).toEqual(['From long ago', 'Redis']);
  });

  it('leaves changes in the journal when their data is not kept any more', async () => {
    const { a, b } = await openTwoTabs();
    b.control.fail = true;
    b.addConcept('From long ago');
    await b.persistence.flush();
    b.close();
    await a.gateway.replaceAll(a.emptySnapshot());
    const { kept } = (await a.gateway.loadWorkspace())!;
    for (const { id } of kept) await a.gateway.deleteKept(id);
    await openApp();
    expect(JSON.stringify(journals())).toContain('From long ago');
  });

  it('recovers changes whose data was replaced and brought back in the meantime', async () => {
    const { a, b, redis } = await openTwoTabs();
    b.control.fail = true;
    edit(b, redis, { missed: 'Draft' });
    await b.persistence.flush();
    b.close();
    await a.gateway.replaceAll(a.emptySnapshot());
    const [kept] = (await a.gateway.loadWorkspace())!.kept;
    await a.gateway.bringBack(kept!.id);
    const next = await openApp();
    expect(shown(next, redis)?.missed).toBe('Draft');
  });

  it('goes on saving after it has failed', async () => {
    const { a, redis } = await openTwoTabs();
    a.control.fail = true;
    edit(a, redis, { title: 'Draft' });
    await a.persistence.flush();
    a.control.fail = false;
    vi.spyOn(a.disturbed, 'replaceAll').mockRejectedValue(new Error('The server is not reachable'));
    await expect(a.replaceWorkspace(a.emptySnapshot())).rejects.toThrow('not reachable');
    expect(await a.persistence.flush()).toBe(true);
    expect((await stored(a, redis))?.title).toBe('Draft');
  });
});

describe('closing a tab', () => {
  it('during a save loses neither the change being saved nor the one after it', async () => {
    const { a, redis } = await openTwoTabs();
    a.control.gate = new Promise(() => {});
    edit(a, redis, { title: 'Redis 8' });
    void a.persistence.flush();
    await tick();
    edit(a, redis, { missed: 'In-memory' });
    const created = a.addConcept('Valkey');
    a.persistence.secure();
    a.close();

    const next = await openApp();
    expect(shown(next, redis)).toMatchObject({ title: 'Redis 8', missed: 'In-memory' });
    expect(shown(next, created)?.title).toBe('Valkey');
  });

  it('is noticed by the next start only, and an open tab keeps its changes to itself', async () => {
    const { a, b, redis } = await openTwoTabs();
    b.control.fail = true;
    write(b, 'Only in this tab');
    edit(b, redis, { documentId: 'doc_1' });
    await b.persistence.flush();
    const c = await openApp();
    // Both would save the same text otherwise.
    expect(c.persistence.pending()).toEqual([]);
    expect(shown(c, redis)?.documentId).toBeNull();
    b.control.fail = false;
    expect(await b.persistence.flush()).toBe(true);
    expect(await storedLines(a)).toEqual(['Only in this tab']);
  });

  it('keeps the changes that several tabs could not save', async () => {
    const { a, b, redis } = await openTwoTabs();
    write(a, 'One\n\nTwo');
    await a.persistence.flush();
    await b.loadDocument('doc_1');
    for (const app of [a, b]) app.control.isOffline = true;
    write(a, 'One from A\n\nTwo');
    write(b, 'One\n\nTwo from B');
    edit(a, redis, { title: 'Redis 8' });
    edit(b, redis, { missed: 'In-memory' });
    for (const app of [a, b]) {
      await app.persistence.flush();
      app.close();
    }
    expect(journals()).toHaveLength(2);
    const next = await openApp();
    await next.loadDocument('doc_1');
    expect(lines(next)).toEqual(['One from A', 'Two from B']);
    expect(shown(next, redis)).toMatchObject({ title: 'Redis 8', missed: 'In-memory' });
    expect(await next.persistence.flush()).toBe(true);
    expect(await storedLines(next)).toEqual(['One from A', 'Two from B']);
    expect(journals()).toEqual([]);
  });

  it('keeps what an earlier version of the app could not save', async () => {
    const app = await openApp();
    const { otherNames: _, ...old } = app.addConcept('Written before the update', {
      typeId: QUESTION_TYPE_ID,
    });
    app.close();
    localStorage.clear();
    const { id: workspaceId } = (await app.gateway.loadWorkspace())!;
    const at = new Date().toISOString();
    const entries = [{ table: 'concepts', id: old.id, value: old, at }];
    localStorage.setItem(
      'haostudy:changes:before',
      JSON.stringify({ version: 22, workspaceId, entries, lost: [] }),
    );
    const next = await openApp();
    expect(await next.persistence.flush()).toBe(true);
    // Version 23 has added the other names.
    expect((await collections(next)).concepts).toMatchObject([{ ...old, otherNames: [] }]);
  });

  it('leaves what a newer version could not save to that version', async () => {
    const app = await openApp();
    const question = app.addConcept('Saved by this version', { typeId: QUESTION_TYPE_ID });
    expect(await app.persistence.flush()).toBe(true);
    app.close();
    const { id: workspaceId } = (await app.gateway.loadWorkspace())!;
    const value = { ...question, title: 'Changed by a newer version', unknown: 'Would be lost' };
    const entries = [{ table: 'concepts', id: question.id, value, at: new Date().toISOString() }];
    const version = currentSchemaVersion() + 1;
    const newer = JSON.stringify({ version, workspaceId, entries, lost: [] });
    localStorage.setItem('haostudy:changes:newer', newer);
    const next = await openApp();
    expect(await next.persistence.flush()).toBe(true);
    expect((await collections(next)).concepts).toMatchObject([{ title: 'Saved by this version' }]);
    expect(localStorage.getItem('haostudy:changes:newer')).toBe(newer);
  });

  it('keeps a new image that could not be saved', async () => {
    const { a } = await openTwoTabs();
    a.control.isOffline = true;
    const url = a.addAttachment(new File(['png'], 'diagram.png', { type: 'image/png' }));
    const id = url.replace('attachment:', '');
    await a.persistence.flush();
    await eventually(() => expect(a.persistence.secure()).toBe(true));
    a.close();
    const next = await openApp();
    expect(await (await next.readAttachment(id)).text()).toBe('png');
    expect(await next.persistence.flush()).toBe(true);
    expect(await (await next.gateway.getFile(id))?.text()).toBe('png');
    expect(await next.gateway.getFileInfo(id)).toMatchObject({ name: 'diagram.png', size: 3 });
    // Nothing is left that a later start would find.
    next.close();
    const last = await openApp();
    expect(last.persistence.pending()).toEqual([]);
  });

  it('keeps the recovery copy until the changes are safe somewhere else', async () => {
    const { a, redis } = await openTwoTabs();
    a.control.fail = true;
    edit(a, redis, { title: 'Redis 8' });
    write(a, 'Unsaved note');
    await a.persistence.flush();
    a.close();
    const copies = () => journals().map(([key]) => key);
    const original = copies();
    expect(original).toHaveLength(1);

    // There is no space for a second copy.
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    const next = await openApp({ fail: true });
    expect(shown(next, redis)?.title).toBe('Redis 8');
    await next.persistence.flush();
    expect(copies()).toEqual(original);
    next.control.fail = false;
    expect(await next.persistence.flush()).toBe(true);
    expect(copies()).toEqual([]);
    expect((await stored(next, redis))?.title).toBe('Redis 8');
    expect(await storedLines(next)).toEqual(['Unsaved note']);
    setItem.mockRestore();
  });

  it('does not count a result twice that was stored before the journal was cleared', async () => {
    const { a } = await openTwoTabs();
    const question = a.transact({ label: 'Add' }, (tx) =>
      createConcept(tx, { typeId: QUESTION_TYPE_ID, title: 'Why?' }),
    );
    await a.persistence.flush();
    const current = (app: App) => app.useEntities.getState().concepts.get(question.id);
    a.transact({ label: 'Rate' }, (tx) => recordResult(tx, question.id, 'no'));
    a.persistence.secure();
    const journaled = journals();
    await a.persistence.flush();
    a.close();
    const b = await openApp();
    b.transact({ label: 'Rate' }, (tx) => recordResult(tx, question.id, 'good'));
    await b.persistence.flush();
    for (const [key, value] of journaled) localStorage.setItem(key, value);

    const next = await openApp();
    expect(current(next)).toMatchObject({ practiceCount: 2, lastResult: 'good' });
    await next.persistence.flush();
    expect(await stored(next, question)).toMatchObject({ practiceCount: 2, lastResult: 'good' });
  });
});

it('undoing the later of two results that were given without knowing of each other leaves the other one', async () => {
  const [a, b] = [await openApp(), await openApp({ on: 2 })];
  const { id } = a.addConcept('Raft');
  await a.persistence.flush();
  await b.checkOrFail();
  const rate = (app: App, rating: Rating) =>
    app.transact({ label: 'Practice' }, (tx) => recordResult(tx, id, rating));
  const summary = (app: App) => {
    const { lastResult, practiceCount } = app.useEntities.getState().concepts.get(id)!;
    return [lastResult, practiceCount];
  };
  rate(a, 'partly');
  await new Promise((resolve) => setTimeout(resolve, 5));
  rate(b, 'good');
  for (const app of [a, b, a, b]) {
    await app.persistence.flush();
    await app.checkOrFail();
  }
  expect([summary(a), summary(b)]).toEqual([
    ['good', 2],
    ['good', 2],
  ]);

  b.undo();
  await b.persistence.flush();
  await a.checkOrFail();
  expect([summary(a), summary(b)]).toEqual([
    ['partly', 1],
    ['partly', 1],
  ]);
  b.redo();
  a.undo();
  for (const app of [a, b, a, b]) {
    await app.persistence.flush();
    await app.checkOrFail();
  }
  expect([summary(a), summary(b)]).toEqual([
    ['good', 1],
    ['good', 1],
  ]);
});
