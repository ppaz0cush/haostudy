import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addConceptToBoard,
  beginAttempt,
  createBoard,
  createConcept,
  createFrame,
  createRelationship,
  createRelationshipType,
  createTemplate,
  createTopic,
  deleteAttempts,
  deleteBoard,
  deleteConcepts,
  deleteQuestions,
  deleteRelationships,
  deleteRelationshipType,
  deleteTemplate,
  deleteTopic,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  markdownToBlocks,
  rateAttempt,
  recordReview,
  updateAttempt,
  updateConcepts,
  updateQuestions,
  updateTopic,
  type Id,
  type Tx,
} from '@/domain';
import { askAsProgram, runSql } from './testing-server';
import { openApp, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

const act = <T>(app: App, operation: (tx: Tx) => T): T =>
  app.transact({ label: 'Test' }, operation);
const state = (app: App) => app.useEntities.getState();
/** Everything that another computer would see, without the dates of the latest change. */
const stored = async (app: App) => {
  await app.persistence.flush();
  const { collections } = (await app.gateway.loadWorkspace())!;
  return JSON.parse(
    JSON.stringify(collections, (key, value) => (key === 'updatedAt' ? undefined : value)),
  ) as typeof collections;
};
const textOf = async (app: App, id: Id) =>
  (await app.gateway.getContent('documents', id))?.plainText;
const entries = async (app: App) => (await app.readTrash()).entries;
const latest = async (app: App) => (await entries(app))[0]!.step;
const restore = async (app: App, step?: string) =>
  app.restoreFromTrash(step ?? (await latest(app)), 'Restore');
/** Nobody wrote this a moment ago, so that it can count as left over. */
const age = () => runSql("UPDATE documents SET updated_at = '2026-01-01T00:00:00.000Z'");

/** Kafka and Redis, and everything that can refer to a concept. */
async function openWithKafka() {
  const app = await openApp();
  const kafka = app.addConcept('Kafka');
  const redis = app.addConcept('Redis');
  app.createDocument(kafka.id, markdownToBlocks('About Kafka'));
  const made = act(app, (tx) => {
    updateConcepts(tx, [kafka.id], { documentId: `doc_${kafka.id}` });
    const topic = createTopic(tx, { name: 'Messaging' });
    updateTopic(tx, topic.id, { fundamentalConceptIds: [redis.id, kafka.id] });
    const board = createBoard(tx, { name: 'Overview' });
    const node = addConceptToBoard(tx, board.id, kafka.id, { x: 30, y: 40 });
    addConceptToBoard(tx, board.id, redis.id, { x: 300, y: 40 });
    const uses = createRelationshipType(tx, { name: 'uses' });
    const connection = createRelationship(tx, {
      sourceId: kafka.id,
      targetId: redis.id,
      typeId: uses.id,
    })!;
    return { topic, board, node, uses, connection };
  });
  const question = app.addQuestion('Why Kafka?', { conceptIds: [kafka.id, redis.id] });
  const attemptId = act(app, (tx) =>
    beginAttempt(tx, { questionId: question.id, plannedMinutes: 45 }),
  )!;
  const documentId = app.createDocument(attemptId, markdownToBlocks('It is a log'));
  act(app, (tx) => {
    updateAttempt(tx, attemptId, { documentId });
    rateAttempt(tx, attemptId, 4);
  });
  await app.persistence.flush();
  return { app, kafka, redis, question, attemptId, ...made };
}

describe('restoring from the trash', () => {
  it('brings back a concept with its text, connections, places and links, also on another computer', async () => {
    const { app, kafka } = await openWithKafka();
    const before = await stored(app);
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    await app.persistence.flush();

    const other = await openApp({ on: 2 });
    expect(await entries(other)).toMatchObject([{ items: [{ name: 'Kafka' }], texts: 1 }]);
    expect(await restore(other)).toEqual({
      restored: { concepts: 1, relationships: 1, boardNodes: 1 },
      incomplete: {},
      replaced: {},
      lostLinks: 0,
    });
    const after = await stored(other);
    // Undo does not promise an order in these lists either.
    const sorted = (value: unknown) =>
      JSON.stringify(value, (_, item: unknown) =>
        Array.isArray(item) ? item.map((entry) => JSON.stringify(entry)).toSorted() : item,
      );
    expect(sorted(after)).toBe(sorted(before));
    expect(await textOf(other, `doc_${kafka.id}`)).toBe('About Kafka');
    expect(await entries(other)).toEqual([]);
  });

  it('brings back every other kind of record', async () => {
    const { app, board, uses, connection, question } = await openWithKafka();
    const before = await stored(app);
    act(app, (tx) => deleteBoard(tx, board.id));
    act(app, (tx) => deleteQuestions(tx, [question.id]));
    act(app, (tx) => deleteRelationshipType(tx, uses.id));
    expect(state(app).relationships.get(connection.id)?.typeId).toBe(FALLBACK_RELATIONSHIP_TYPE_ID);
    for (const { step } of await entries(app)) await restore(app, step);
    expect(state(app).relationships.get(connection.id)?.typeId).toBe(uses.id);
    const after = await stored(app);
    for (const table of [
      'boards',
      'boardNodes',
      'questions',
      'questionReviews',
      'attempts',
      'relationshipTypes',
    ] as const) {
      expect(after[table].toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(
        before[table].toSorted((a, b) => a.id.localeCompare(b.id)),
      );
    }
  });

  it('brings back an attempt that was thrown away, unless its question is gone as well', async () => {
    const { app, attemptId, question } = await openWithKafka();
    const { attempts } = await stored(app);
    act(app, (tx) => deleteAttempts(tx, [attemptId]));
    const step = await latest(app);
    expect(await entries(app)).toMatchObject([{ items: [{ name: 'Why Kafka?' }], texts: 1 }]);
    act(app, (tx) => deleteQuestions(tx, [question.id]));
    expect(await restore(app, step)).toMatchObject({ restored: {}, incomplete: { attempts: 1 } });
    await restore(app);
    expect(await restore(app, step)).toMatchObject({ restored: { attempts: 1 }, incomplete: {} });
    expect((await stored(app)).attempts).toEqual(attempts);
    expect(await textOf(app, `doc_${attemptId}`)).toBe('It is a log');
  });

  it('gives back links, and nothing else, to what has been edited since', async () => {
    const { app, kafka, redis, question } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    act(app, (tx) => updateQuestions(tx, [question.id], { title: 'Why a log?', note: 'New' }));
    await restore(app);
    const { title, note, conceptIds } = state(app).questions.get(question.id)!;
    expect({ title, note }).toEqual({ title: 'Why a log?', note: 'New' });
    expect(new Set(conceptIds)).toEqual(new Set([kafka.id, redis.id]));
  });

  it('gives back no link that was removed on purpose since', async () => {
    const { app, kafka, redis, question, topic } = await openWithKafka();
    act(app, (tx) => {
      updateConcepts(tx, [kafka.id], { topicIds: [topic.id] });
      updateQuestions(tx, [question.id], { topicIds: [topic.id] });
    });
    await app.persistence.flush();
    // It takes the topic from the concept and from the question about it.
    act(app, (tx) => deleteTopic(tx, topic.id));
    act(app, (tx) => updateQuestions(tx, [question.id], { conceptIds: [redis.id] }));
    await restore(app);
    expect(state(app).concepts.get(kafka.id)?.topicIds).toEqual([topic.id]);
    expect(state(app).questions.get(question.id)).toMatchObject({
      topicIds: [topic.id],
      conceptIds: [redis.id],
    });
  });

  it('separates two deletions that were saved together', async () => {
    const { app, kafka, redis, question } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    act(app, (tx) => deleteConcepts(tx, [redis.id]));
    const [ofRedis, ofKafka] = (await entries(app)).toSorted((a) =>
      a.items[0]!.name === 'Redis' ? -1 : 1,
    );
    await restore(app, ofKafka!.step);
    expect(state(app).questions.get(question.id)?.conceptIds).toEqual([kafka.id]);
    await restore(app, ofRedis!.step);
    expect(new Set(state(app).questions.get(question.id)?.conceptIds)).toEqual(
      new Set([kafka.id, redis.id]),
    );
  });

  it('keeps a connection in the trash until both of its concepts exist', async () => {
    const { app, kafka, redis, connection } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const ofKafka = await latest(app);
    act(app, (tx) => deleteConcepts(tx, [redis.id]));
    const ofRedis = (await entries(app)).find(({ step }) => step !== ofKafka)!.step;
    expect(await restore(app, ofKafka)).toMatchObject({
      restored: { concepts: 1 },
      incomplete: { relationships: 1 },
    });
    expect(await entries(app)).toHaveLength(2);
    await restore(app, ofRedis);
    expect(await restore(app, ofKafka)).toMatchObject({ restored: { relationships: 1 } });
    expect(state(app).relationships.has(connection.id)).toBe(true);
    expect(await entries(app)).toEqual([]);
  });

  it('does not double a connection that was drawn again', async () => {
    const { app, kafka, redis, uses, connection } = await openWithKafka();
    act(app, (tx) => deleteRelationships(tx, [connection.id]));
    act(app, (tx) =>
      createRelationship(tx, { sourceId: kafka.id, targetId: redis.id, typeId: uses.id }),
    );
    expect(await restore(app)).toMatchObject({ restored: {}, replaced: { relationships: 1 } });
    expect(state(app).relationships.size).toBe(1);
  });

  it.each(['at once', 'later'])(
    'tells about links to something that was deleted as well, and keeps them when undone %s',
    async (when) => {
      const { app, kafka, question } = await openWithKafka();
      const { conceptIds } = state(app).questions.get(question.id)!;
      act(app, (tx) => deleteQuestions(tx, [question.id]));
      const ofQuestion = await latest(app);
      act(app, (tx) => deleteConcepts(tx, [kafka.id]));
      expect(await restore(app, ofQuestion)).toMatchObject({ lostLinks: 1 });
      if (when === 'later') await app.persistence.flush();
      app.undo();
      for (const name of ['Kafka', 'Why Kafka?']) {
        const entry = (await entries(app)).find(({ items }) => items[0]!.name === name)!;
        expect(await restore(app, entry.step)).toMatchObject({ lostLinks: 0 });
      }
      expect(state(app).questions.get(question.id)?.conceptIds).toEqual(conceptIds);
    },
  );

  it('can be undone, and is refused when somebody else was faster', async () => {
    const { app, kafka } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const step = await latest(app);
    await restore(app, step);
    app.undo();
    expect(state(app).concepts.has(kafka.id)).toBe(false);
    expect(await entries(app)).toMatchObject([{ items: [{ name: 'Kafka' }] }]);

    const other = await openApp({ on: 2 });
    await restore(other);
    await other.persistence.flush();
    expect(await restore(app, step)).toBeNull();
    expect(state(app).concepts.has(kafka.id)).toBe(true);
  });

  it('ends with one of each when two computers do it at the same moment', async () => {
    const { app, kafka } = await openWithKafka();
    const before = await stored(app);
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const step = await latest(app);
    const other = await openApp({ on: 2 });
    await Promise.all([restore(app, step), restore(other, step)]);
    await Promise.all([app.persistence.flush(), other.persistence.flush()]);
    const after = await stored(app);
    for (const table of ['concepts', 'relationships', 'boardNodes'] as const) {
      expect(after[table]).toHaveLength(before[table].length);
    }
    expect(await entries(app)).toEqual([]);
  });

  it('fails when nobody can tell what others have deleted, and loses nothing that was typed before', async () => {
    const [a, b] = [await openApp(), await openApp({ on: 2 })];
    const { id } = a.addQuestion('What is Redis?');
    await a.persistence.flush();
    await b.checkNow();
    // This tab has edited and deleted the question, and could not save that yet. Another computer has deleted it, too.
    a.control.fail = true;
    act(a, (tx) => updateQuestions(tx, [id], { title: 'Only typed here' }));
    act(a, (tx) => deleteQuestions(tx, [id]));
    act(b, (tx) => deleteQuestions(tx, [id]));
    await b.persistence.flush();

    const step = await latest(a);
    vi.spyOn(a.disturbed, 'fetchChanges').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(restore(a, step)).rejects.toThrow('Failed to fetch');
    expect(await restore(a, step)).toMatchObject({ restored: { questions: 1 } });
    a.control.fail = false;
    await a.persistence.flush();
    expect(state(a).questions.get(id)?.title).toBe('What is Redis?');
    const { states } = await a.readHistory('questions', id);
    expect(states.map(({ value }) => value.title)).toContain('Only typed here');
  });

  it('counts the reviews of a question that comes back without one of them', async () => {
    const [a, b] = [await openApp(), await openApp({ on: 2 })];
    const { id } = a.addQuestion('What is Redis?');
    await a.persistence.flush();
    // The review is stored, but this tab does not know. So it stores the review again, and deletes it on its own.
    a.control.losesAnswers = true;
    act(a, (tx) => recordReview(tx, id, 4));
    await a.persistence.flush();
    await b.checkNow();
    act(b, (tx) => deleteQuestions(tx, [id]));
    await b.persistence.flush();
    a.control.losesAnswers = false;
    await a.persistence.flush();

    await b.checkNow();
    const { step } = (await entries(b)).find(({ deleted }) => deleted.questions)!;
    await restore(b, step);
    expect(state(b).questions.get(id)?.reviewCount).toBe(state(b).questionReviews.size);
  });

  it('works for thousands of records, and for records in an earlier format', async () => {
    const app = await openApp();
    const ids = act(app, (tx) => {
      const board = createBoard(tx, { name: 'Large' });
      return Array.from({ length: 1200 }, (_, index) => {
        const { id } = createConcept(tx, { title: `Concept ${index}` });
        addConceptToBoard(tx, board.id, id, { x: index, y: 0 });
        return id;
      });
    });
    await app.persistence.flush();
    act(app, (tx) => deleteConcepts(tx, ids));
    await app.persistence.flush();
    await runSql(
      `UPDATE changes SET data_version = 4, before = json_set(before, '$.status', 'needs-review')
       WHERE kind = 'delete' AND table_name = 'concepts'`,
    );
    const [entry, ...others] = await entries(app);
    expect(others).toEqual([]);
    expect(entry).toMatchObject({ itemCount: 1200, deleted: { concepts: 1200, boardNodes: 1200 } });
    await restore(app);
    const { concepts, boardNodes } = await stored(app);
    expect(concepts).toHaveLength(1200);
    expect(boardNodes).toHaveLength(1200);
    expect(new Set(concepts.map(({ status }) => status))).toEqual(new Set(['editing']));
  });

  /** A board with 150 concepts of its own, which are connected, and with Kafka, which is elsewhere, too. */
  async function openWithLargeBoard() {
    const all = await openWithKafka();
    const { app, kafka } = all;
    const large = act(app, (tx) => createBoard(tx, { name: 'Large' }));
    const ids = act(app, (tx) => {
      createFrame(tx, large.id, {
        title: 'All',
        color: 'blue',
        x: 0,
        y: 0,
        width: 400,
        height: 300,
      });
      addConceptToBoard(tx, large.id, kafka.id, { x: 5, y: 5 });
      return Array.from({ length: 150 }, (_, index) => {
        const { id } = createConcept(tx, { title: `Concept ${index}` });
        addConceptToBoard(tx, large.id, id, { x: index, y: 0 });
        createRelationship(tx, { sourceId: id, targetId: kafka.id });
        return id;
      });
    });
    const documentId = app.createDocument(ids[0]!, markdownToBlocks('Only here'));
    act(app, (tx) => updateConcepts(tx, [ids[0]!], { documentId }));
    const before = await stored(app);
    act(app, (tx) => {
      deleteBoard(tx, large.id);
      deleteConcepts(tx, ids);
    });
    return { ...all, large, ids, before, documentId };
  }
  const byId = (records: Awaited<ReturnType<typeof stored>>) =>
    Object.fromEntries(
      Object.entries(records).map(([table, rows]) => [
        table,
        rows.toSorted((a, b) => a.id.localeCompare(b.id)),
      ]),
    );

  it('brings back a board with everything that was deleted with it, as Undo does', async () => {
    const { app, before, documentId } = await openWithLargeBoard();
    await app.persistence.flush();
    app.undo();
    expect(byId(await stored(app))).toEqual(byId(before));
    app.redo();
    await app.persistence.flush();

    // It was saved in several requests, and is one entry all the same.
    const [entry, ...others] = await entries(app);
    expect(others).toEqual([]);
    expect(entry).toMatchObject({
      itemCount: 151,
      texts: 1,
      deleted: { boards: 1, boardFrames: 1, boardNodes: 151, concepts: 150, relationships: 150 },
    });
    expect(await restore(app)).toMatchObject({ incomplete: {}, lostLinks: 0 });
    expect(byId(await stored(app))).toEqual(byId(before));
    expect(await textOf(app, documentId)).toBe('Only here');
  });

  it('brings back such a board without a concept that had stayed and is gone since', async () => {
    const { app, kafka, large, ids } = await openWithLargeBoard();
    const ofBoard = await latest(app);
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    expect(await restore(app, ofBoard)).toMatchObject({
      restored: { boards: 1, concepts: 150, boardNodes: 150 },
      incomplete: { relationships: 150, boardNodes: 1 },
    });
    expect(state(app).boards.has(large.id)).toBe(true);
    expect(ids.every((id) => state(app).concepts.has(id))).toBe(true);

    await restore(app, (await entries(app)).find(({ step }) => step !== ofBoard)!.step);
    await restore(app, ofBoard);
    expect(state(app).relationships.size).toBe(151);
    expect(await entries(app)).toEqual([]);
  });
});

type Kafka = Awaited<ReturnType<typeof openWithKafka>>;
type Step = (tx: Tx, all: Kafka) => unknown;

describe('restoring by a program', () => {
  const deleteKafka: Step = (tx, { kafka }) => deleteConcepts(tx, [kafka.id]);
  it.each<[string, Step, Step]>([
    ['a concept', deleteKafka, () => {}],
    [
      'a concept, and somebody has worked on since',
      deleteKafka,
      (tx, { question, topic, redis }) => {
        updateQuestions(tx, [question.id], { title: 'Tại sao? 🤔', conceptIds: [redis.id] });
        updateTopic(tx, topic.id, { name: 'Hàng đợi' });
      },
    ],
    [
      'a concept without another one',
      deleteKafka,
      (tx, { redis }) => deleteConcepts(tx, [redis.id]),
    ],
    [
      'two concepts, and one of the places is gone',
      (tx, { kafka, redis }) => deleteConcepts(tx, [kafka.id, redis.id]),
      (tx, { board }) => deleteBoard(tx, board.id),
    ],
    ['a topic', (tx, { topic }) => deleteTopic(tx, topic.id), deleteKafka],
    ['a board', (tx, { board }) => deleteBoard(tx, board.id), deleteKafka],
    ['a kind of connection', (tx, { uses }) => deleteRelationshipType(tx, uses.id), () => {}],
    ['a question', (tx, { question }) => deleteQuestions(tx, [question.id]), deleteKafka],
    [
      'a question and a connection that was drawn again',
      (tx, { question, connection }) => {
        deleteQuestions(tx, [question.id]);
        deleteRelationships(tx, [connection.id]);
      },
      (tx, { kafka, redis, uses }) =>
        createRelationship(tx, { sourceId: kafka.id, targetId: redis.id, typeId: uses.id }),
    ],
  ])('has the same result as in the app: %s', async (_, deleteSome, goOn) => {
    const all = await openWithKafka();
    const { app, kafka, topic } = all;
    act(app, (tx) => updateConcepts(tx, [kafka.id], { topicIds: [topic.id] }));
    await app.persistence.flush();
    act(app, (tx) => deleteSome(tx, all));
    const step = await latest(app);
    act(app, (tx) => goOn(tx, all));
    await app.persistence.flush();

    const deleted = await stored(app);
    await runSql('BEGIN');
    const told = (await restore(app, step))!;
    const byApp = await stored(app);
    await runSql('ROLLBACK');
    expect(await stored(app)).toEqual(deleted);
    const { answer } = await askAsProgram('POST', `/trash/${step}/restore`);
    expect(await stored(app)).toEqual(byApp);

    const { restored, stays, unlinked } = answer as RestoredEntry;
    const total = (counts: object) => Object.values(counts).reduce((sum, count) => sum + count, 0);
    expect(restored).toHaveLength(total(told.restored));
    expect(stays).toHaveLength(total({ ...told.incomplete, ...told.replaced }));
    expect(unlinked.flatMap(({ missing }) => missing)).toHaveLength(told.lostLinks);
  });
});

interface RestoredEntry {
  restored: object[];
  stays: object[];
  unlinked: { missing: Id[] }[];
}

describe('deleting for good', () => {
  it('removes the text, and a late undo brings back the concept without it', async () => {
    const { app, kafka } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const { revision } = await app.readTrash();
    await app.deleteForGood(revision);
    expect(await entries(app)).toEqual([]);
    expect(await textOf(app, `doc_${kafka.id}`)).toBeUndefined();
    app.undo();
    await app.persistence.flush();
    expect(app.useSaveStatus.getState()).toMatchObject({ phase: 'saved', error: null });
    const { concepts } = await stored(app);
    expect(concepts.find(({ id }) => id === kafka.id)).toMatchObject({
      title: 'Kafka',
      documentId: null,
    });
  });

  it('spares the text of a concept that another tab is about to bring back', async () => {
    const { app, kafka } = await openWithKafka();
    const other = await openApp();
    other.transact({ label: 'Delete' }, (tx) => deleteConcepts(tx, [kafka.id]));
    await other.persistence.flush();
    const { revision } = await app.readTrash();
    other.control.fail = true;
    other.undo();
    await other.persistence.flush();
    await app.deleteForGood(revision);
    other.control.fail = false;
    expect(await other.persistence.flush()).toBe(true);
    const { concepts } = await stored(app);
    expect(concepts.find(({ id }) => id === kafka.id)?.documentId).toBe(`doc_${kafka.id}`);
    expect(await textOf(app, `doc_${kafka.id}`)).toBe('About Kafka');
  });

  it('is refused when all data was replaced since', async () => {
    const { app, kafka } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const { revision } = await app.readTrash();
    await app.gateway.replaceAll(app.emptySnapshot());
    await expect(app.deleteForGood(revision)).rejects.toThrow('replaced');
  });
});

describe('a deleted template', () => {
  it('comes back with its text and its place, and is no left-over text meanwhile', async () => {
    const app = await openApp();
    const add = (name: string, documentId: Id | null = null) =>
      act(app, (tx) => createTemplate(tx, { name, documentId }));
    app.saveDocument('doc_mine', markdownToBlocks('## The trick'));
    const mine = add('Mine', 'doc_mine');
    add('Another');
    await app.persistence.flush();
    act(app, (tx) => deleteTemplate(tx, mine.id));
    await app.persistence.flush();
    await age();
    expect((await app.readOwnerless()).items).toEqual([]);
    await restore(app);
    expect((await stored(app)).templates).toContainEqual(
      expect.objectContaining({ id: mine.id, documentId: 'doc_mine', order: mine.order }),
    );
    expect(await textOf(app, 'doc_mine')).toBe('The trick');
  });
});

describe('texts and drawings that belong to nothing', () => {
  it('return to the concept they were written for', async () => {
    const { app, kafka } = await openWithKafka();
    act(app, (tx) => updateConcepts(tx, [kafka.id], { documentId: null }));
    await app.persistence.flush();
    await age();
    const { items } = await app.readOwnerless();
    expect(items).toMatchObject([{ id: `doc_${kafka.id}`, excerpt: 'About Kafka' }]);
    expect(await app.adoptOwnerless(items[0]!)).toEqual({ collection: 'concepts', id: kafka.id });
    // It is about what this tab has just done, whether that is saved already or not.
    expect((await app.readOwnerless()).items).toEqual([]);
  });

  it('get a concept of their own when there is none', async () => {
    const app = await openApp();
    app.saveDocument('doc_1', markdownToBlocks('Lost'));
    const drawingId = app.createDrawing({
      format: 'excalidraw',
      formatVersion: 1,
      scene: [],
      files: {},
      plainText: 'Lost boxes',
    });
    await app.persistence.flush();
    await age();
    await runSql("UPDATE drawings SET updated_at = '2026-01-01T00:00:00.000Z'");
    const { items } = await app.readOwnerless();
    expect(items.map(({ id }) => id).toSorted()).toEqual(['doc_1', drawingId]);
    for (const item of items) await app.adoptOwnerless(item);
    await app.persistence.flush();
    const { concepts } = await stored(app);
    expect(concepts.map(({ title }) => title).toSorted()).toEqual([
      'Restored drawing',
      'Restored text',
    ]);
    expect((await app.readOwnerless()).items).toEqual([]);
  });
});
