import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createChoice,
  createField,
  createFolder,
  createRelationship,
  createTableView,
  createTopic,
  deleteConcepts,
  deleteField,
  deleteFolder,
  deleteRelationships,
  deleteRelationshipType,
  deleteTopic,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  markdownToBlocks,
  moveTopic,
  recordResult,
  setValue,
  updateConcepts,
  updateTopic,
  type DocBlock,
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
/** Nobody has promised an order, neither of records nor in the lists of them. */
const sorted = (records: object) =>
  JSON.stringify(records, (_, item: unknown) =>
    Array.isArray(item) ? item.map((entry) => JSON.stringify(entry)).toSorted() : item,
  );
const textOf = async (app: App, id: Id) =>
  (await app.gateway.getContent('documents', id))?.plainText;
const entries = async (app: App) => (await app.readTrash()).entries;
const entryOf = async (app: App, name: string) =>
  (await entries(app)).find(({ items }) => items.some((item) => item.name === name))!.step;
const restore = async (app: App, step?: string) =>
  app.restoreFromTrash(step ?? (await entries(app))[0]!.step, 'Restore');
/** Nobody wrote this a moment ago, so that it can count as left over. */
const age = async () => {
  for (const table of ['documents', 'drawings']) {
    await runSql(`UPDATE ${table} SET updated_at = '2026-01-01T00:00:00.000Z'`);
  }
};
const drawingBlock = (drawingId: Id): DocBlock => ({
  id: `b_${drawingId}`,
  type: 'drawing',
  props: { drawingId },
  children: [],
});

/** Kafka and Redis, and everything that can belong to a concept or lead to it. */
async function openWithKafka() {
  const app = await openApp();
  const [kafka, redis] = [app.addConcept('Kafka'), app.addConcept('Redis')];
  const partition = app.addConcept('Partition');
  const drawingId = app.createDrawing({
    format: 'graph',
    formatVersion: 1,
    scene: {
      nodes: [{ id: 'n', text: 'Partition', link: `/concepts/${partition.id}` }],
      arrows: [],
      frames: [],
    },
    files: {},
    plainText: 'Partition',
  });
  const documentId = app.createDocument(kafka.id, [
    ...markdownToBlocks('About **Kafka** 🚀{>>ghi chú<<}'),
    drawingBlock(drawingId),
  ]);
  const made = act(app, (tx) => {
    const topic = createTopic(tx, { name: 'Messaging' });
    const field = createField(tx, { name: 'Company', holds: 'choices', isMultiple: true });
    const choice = createChoice(tx, { fieldId: field.id, name: 'Grab' })!;
    updateConcepts(tx, [kafka.id], {
      documentId,
      topicIds: [topic.id],
      otherNames: ['Hàng đợi'],
      missed: 'Consumer groups',
    });
    setValue(tx, [kafka.id], field.id, [choice.id]);
    const line = createRelationship(tx, {
      sourceId: kafka.id,
      targetId: redis.id,
      typeId: 'rlt_uses',
      label: 'để lưu',
      note: 'TTL',
    })!;
    for (const rating of ['no', 'good'] as const) recordResult(tx, kafka.id, rating);
    return { topic, field, choice, line };
  });
  await app.persistence.flush();
  return { app, kafka, redis, partition, documentId, drawingId, ...made };
}

describe('restoring from the trash', () => {
  it('brings back a concept with everything of it, also on another computer', async () => {
    const { app, kafka, documentId, drawingId } = await openWithKafka();
    const before = await stored(app);
    const page = await app.gateway.getContent('documents', documentId);
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    await app.persistence.flush();

    const other = await openApp({ on: 2 });
    expect(await entries(other)).toMatchObject([{ items: [{ name: 'Kafka' }], texts: 1 }]);
    expect(await restore(other)).toEqual({
      restored: { concepts: 1, relationships: 1, practiceResults: 2 },
      incomplete: {},
      replaced: {},
      lostLinks: 0,
    });
    expect(sorted(await stored(other))).toBe(sorted(before));
    expect(await app.gateway.getContent('documents', documentId)).toEqual(page);
    expect((await app.gateway.getContent('drawings', drawingId))?.content.plainText).toBe(
      'Partition',
    );
    expect(await entries(other)).toEqual([]);
  });

  it('brings back what went along, because it was only used on that page', async () => {
    const { app, kafka, partition } = await openWithKafka();
    const before = await stored(app);
    const find = await app.findOnlyUsedHere([kafka.id]);
    const along = find().filter(({ goes }) => goes);
    expect(along.map(({ concept }) => concept.id)).toEqual([partition.id]);
    act(app, (tx) => deleteConcepts(tx, [kafka.id, ...along.map(({ concept }) => concept.id)]));
    expect(await entries(app)).toMatchObject([{ itemCount: 2, deleted: { concepts: 2 } }]);
    await restore(app);
    expect(sorted(await stored(app))).toBe(sorted(before));
  });

  it('brings back every other kind of record', async () => {
    const { app, topic, field, line } = await openWithKafka();
    const { folder } = act(app, (tx) => {
      const made = createFolder(tx, { name: 'Interview' })!;
      const inside = createFolder(tx, { name: 'System design', parentId: made.id })!;
      createTableView(tx, { folderId: inside.id, name: 'Khó 🔥' });
      const below = createTopic(tx, { name: 'Streams', parentId: topic.id });
      updateTopic(tx, below.id, { color: 'red' });
      return { folder: made };
    });
    const before = await stored(app);
    const deletions: ((tx: Tx) => unknown)[] = [
      (tx) => deleteFolder(tx, folder.id),
      (tx) => deleteField(tx, field.id),
      (tx) => deleteTopic(tx, topic.id),
      (tx) => deleteRelationshipType(tx, 'rlt_uses'),
      (tx) => deleteRelationships(tx, [line.id]),
    ];
    for (const deletion of deletions) {
      act(app, deletion);
      await app.persistence.flush();
    }
    expect(await entries(app)).toHaveLength(5);
    for (const { step } of await entries(app)) await restore(app, step);
    expect(await entries(app)).toEqual([]);
    const after = await stored(app);
    for (const table of Object.keys(before) as (keyof typeof before)[]) {
      expect(JSON.parse(sorted(after[table])), table).toEqual(JSON.parse(sorted(before[table])));
    }
  });

  it('gives back links, and nothing else, to what has been edited since', async () => {
    const { app, kafka, redis, topic } = await openWithKafka();
    act(app, (tx) => updateConcepts(tx, [redis.id], { topicIds: [topic.id] }));
    await app.persistence.flush();
    act(app, (tx) => deleteTopic(tx, topic.id));
    act(app, (tx) => updateConcepts(tx, [kafka.id], { title: 'Kafka 4', missed: 'New' }));
    await restore(app);
    expect(state(app).concepts.get(kafka.id)).toMatchObject({
      title: 'Kafka 4',
      missed: 'New',
      topicIds: [topic.id],
    });
    expect(state(app).concepts.get(redis.id)?.topicIds).toEqual([topic.id]);
  });

  it.each(['saved', 'not saved'])(
    'brings concepts back from the topic above, also when moving the topic was %s before',
    async (when) => {
      const { app, kafka, topic } = await openWithKafka();
      const above = act(app, (tx) => {
        const made = createTopic(tx, { name: 'Systems' });
        moveTopic(tx, topic.id, made.id);
        return made;
      });
      if (when === 'saved') await app.persistence.flush();
      act(app, (tx) => deleteTopic(tx, topic.id));
      expect(state(app).concepts.get(kafka.id)?.topicIds).toEqual([above.id]);
      await restore(app);
      expect(state(app).concepts.get(kafka.id)?.topicIds).toEqual([topic.id]);
      expect(state(app).topics.get(topic.id)?.parentId).toBe(above.id);
    },
  );

  it('keeps a line in the trash until both of its concepts exist', async () => {
    const { app, kafka, redis, line } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    act(app, (tx) => deleteConcepts(tx, [redis.id]));
    const ofKafka = await entryOf(app, 'Kafka');
    expect(await restore(app, ofKafka)).toMatchObject({
      restored: { concepts: 1 },
      incomplete: { relationships: 1 },
    });
    expect(await entries(app)).toHaveLength(2);
    await restore(app, await entryOf(app, 'Redis'));
    expect(await restore(app, ofKafka)).toMatchObject({ restored: { relationships: 1 } });
    expect(state(app).relationships.get(line.id)).toMatchObject({ label: 'để lưu', note: 'TTL' });
    expect(await entries(app)).toEqual([]);
  });

  it('does not double a line that was drawn again, and gives one without its kind the general one', async () => {
    const { app, kafka, redis, line } = await openWithKafka();
    const ends = { sourceId: kafka.id, targetId: redis.id };
    act(app, (tx) => deleteRelationships(tx, [line.id]));
    const again = act(app, (tx) => createRelationship(tx, { ...ends, typeId: 'rlt_uses' }))!;
    expect(await restore(app)).toMatchObject({ restored: {}, replaced: { relationships: 1 } });
    act(app, (tx) => deleteRelationships(tx, [again.id]));
    act(app, (tx) => deleteRelationshipType(tx, 'rlt_uses'));
    await restore(app, await entryOf(app, 'Kafka → Redis'));
    const [shown, ...others] = [...state(app).relationships.values()];
    expect(others).toEqual([]);
    expect(shown?.typeId).toBe(FALLBACK_RELATIONSHIP_TYPE_ID);
  });

  it.each(['at once', 'later'])(
    'tells about links to something that was deleted as well, and keeps them when undone %s',
    async (when) => {
      const { app, kafka, topic } = await openWithKafka();
      const { topicIds } = state(app).concepts.get(kafka.id)!;
      act(app, (tx) => deleteConcepts(tx, [kafka.id]));
      const ofKafka = await entryOf(app, 'Kafka');
      act(app, (tx) => deleteTopic(tx, topic.id));
      expect(await restore(app, ofKafka)).toMatchObject({ lostLinks: 1 });
      if (when === 'later') await app.persistence.flush();
      app.undo();
      for (const name of ['Messaging', 'Kafka']) {
        expect(await restore(app, await entryOf(app, name))).toMatchObject({ lostLinks: 0 });
      }
      expect(state(app).concepts.get(kafka.id)?.topicIds).toEqual(topicIds);
    },
  );

  it('can be undone, and is refused when somebody else was faster', async () => {
    const { app, kafka } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const step = await entryOf(app, 'Kafka');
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
    const step = await entryOf(app, 'Kafka');
    const other = await openApp({ on: 2 });
    await Promise.all([restore(app, step), restore(other, step)]);
    await Promise.all([app.persistence.flush(), other.persistence.flush()]);
    expect(sorted(await stored(app))).toBe(sorted(before));
    expect(await entries(app)).toEqual([]);
  });

  it('fails when nobody can tell what others have deleted, and loses nothing that was typed before', async () => {
    const [a, b] = [await openApp(), await openApp({ on: 2 })];
    const { id } = a.addConcept('What is Redis?');
    await a.persistence.flush();
    await b.checkNow();
    // This tab has edited and deleted it, and could not save that yet. Another computer has deleted it, too.
    a.control.fail = true;
    act(a, (tx) => updateConcepts(tx, [id], { title: 'Only typed here' }));
    act(a, (tx) => deleteConcepts(tx, [id]));
    act(b, (tx) => deleteConcepts(tx, [id]));
    await b.persistence.flush();

    const { step } = (await entries(a))[0]!;
    vi.spyOn(a.disturbed, 'fetchChanges').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(restore(a, step)).rejects.toThrow('Failed to fetch');
    expect(await restore(a, step)).toMatchObject({ restored: { concepts: 1 } });
    a.control.fail = false;
    await a.persistence.flush();
    const { states } = await a.readHistory('concepts', id);
    expect([...states.map(({ value }) => value.title), state(a).concepts.get(id)?.title]).toEqual(
      expect.arrayContaining(['Only typed here', 'What is Redis?']),
    );
  });

  it('counts the results of a concept that comes back without one of them', async () => {
    const [a, b] = [await openApp(), await openApp({ on: 2 })];
    const { id } = a.addConcept('What is Redis?');
    await a.persistence.flush();
    // The result is stored, but this tab does not know. So it stores the result again, and deletes it on its own.
    a.control.losesAnswers = true;
    act(a, (tx) => recordResult(tx, id, 'good'));
    await a.persistence.flush();
    await b.checkNow();
    act(b, (tx) => deleteConcepts(tx, [id]));
    await b.persistence.flush();
    a.control.losesAnswers = false;
    await a.persistence.flush();

    await b.checkNow();
    await restore(b, await entryOf(b, 'What is Redis?'));
    expect(state(b).concepts.get(id)?.practiceCount).toBe(state(b).practiceResults.size);
  });

  it('works for a thousand records that were saved in several requests, and for those of an earlier version', async () => {
    const app = await openApp();
    const hub = app.addConcept('Hub');
    const ids = act(app, (tx) =>
      Array.from({ length: 1200 }, (_, index) => {
        const { id } = createConcept(tx, index);
        createRelationship(tx, { sourceId: id, targetId: hub.id });
        return id;
      }),
    );
    const before = await stored(app);
    act(app, (tx) => deleteConcepts(tx, ids));
    await app.persistence.flush();
    // Version 23 has added the other names.
    await runSql(
      `UPDATE changes SET data_version = 22, before = json_remove(before, '$.otherNames')
       WHERE kind = 'delete' AND table_name = 'concepts'`,
    );
    const [entry, ...others] = await entries(app);
    expect(others).toEqual([]);
    expect(entry).toMatchObject({
      itemCount: 1200,
      deleted: { concepts: 1200, relationships: 1200 },
    });
    await restore(app);
    expect(sorted(await stored(app))).toBe(sorted(before));
  });
});
const createConcept = (tx: Tx, index: number) => {
  const id = `cpt_many-${index}`;
  const like = tx.list('concepts')[0]!;
  tx.put('concepts', { ...like, id, title: `Concept ${index}` });
  return { id };
};

type Kafka = Awaited<ReturnType<typeof openWithKafka>>;
type Step = (tx: Tx, all: Kafka) => unknown;

describe('restoring by a program', () => {
  const deleteKafka: Step = (tx, { kafka }) => deleteConcepts(tx, [kafka.id]);
  it.each<[string, Step, Step]>([
    ['a concept', deleteKafka, () => {}],
    [
      'a concept whose name and topic others have by now',
      deleteKafka,
      (tx, { redis, topic }) => {
        updateConcepts(tx, [redis.id], { title: 'Kafka', otherNames: ['hàng đợi'] });
        updateTopic(tx, topic.id, { name: 'Hàng đợi' });
      },
    ],
    [
      'a concept without another one',
      deleteKafka,
      (tx, { redis }) => deleteConcepts(tx, [redis.id]),
    ],
    [
      'two concepts, and the topic and a field are gone',
      (tx, { kafka, redis }) => deleteConcepts(tx, [kafka.id, redis.id]),
      (tx, { topic, field }) => {
        deleteTopic(tx, topic.id);
        deleteField(tx, field.id);
      },
    ],
    ['a topic', (tx, { topic }) => deleteTopic(tx, topic.id), deleteKafka],
    ['a field with its choices', (tx, { field }) => deleteField(tx, field.id), deleteKafka],
  ])('has the same result as in the app: %s', async (_, deleteSome, goOn) => {
    const all = await openWithKafka();
    const { app } = all;
    act(app, (tx) => deleteSome(tx, all));
    const { step } = (await entries(app))[0]!;
    act(app, (tx) => goOn(tx, all));
    const deleted = await stored(app);
    await runSql('BEGIN');
    const told = (await restore(app, step))!;
    const byApp = await stored(app);
    await runSql('ROLLBACK');
    expect(await stored(app)).toEqual(deleted);
    const { answer } = await askAsProgram('POST', `/trash/${step}/restore`);
    expect(sorted(await stored(app))).toBe(sorted(byApp));

    const { restored, stays, unlinked } = answer as {
      restored: object[];
      stays: object[];
      unlinked: { missing: Id[] }[];
    };
    const total = (counts: object) => Object.values(counts).reduce((sum, count) => sum + count, 0);
    expect(restored).toHaveLength(total(told.restored));
    expect(stays).toHaveLength(total({ ...told.incomplete, ...told.replaced }));
    expect(unlinked.flatMap(({ missing }) => missing)).toHaveLength(told.lostLinks);
  });
});

describe('deleting for good', () => {
  it('removes the page, and a late undo brings back the concept without it', async () => {
    const { app, kafka, documentId } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const { revision } = await app.readTrash();
    await app.deleteForGood(revision);
    expect(await entries(app)).toEqual([]);
    expect(await textOf(app, documentId)).toBeUndefined();
    app.undo();
    await app.persistence.flush();
    expect(app.useSaveStatus.getState()).toMatchObject({ phase: 'saved', error: null });
    const { concepts } = await stored(app);
    expect(concepts.find(({ id }) => id === kafka.id)).toMatchObject({
      title: 'Kafka',
      documentId: null,
    });
  });

  it('spares the page and the drawing of a concept that another tab is about to bring back', async () => {
    const { app, kafka, documentId, drawingId } = await openWithKafka();
    const other = await openApp();
    act(other, (tx) => deleteConcepts(tx, [kafka.id]));
    await other.persistence.flush();
    const { revision } = await app.readTrash();
    other.control.fail = true;
    other.undo();
    await other.persistence.flush();
    await app.deleteForGood(revision);
    other.control.fail = false;
    expect(await other.persistence.flush()).toBe(true);
    const { concepts } = await stored(app);
    expect(concepts.find(({ id }) => id === kafka.id)?.documentId).toBe(documentId);
    expect(await textOf(app, documentId)).toContain('About Kafka');
    expect(await app.gateway.getContent('drawings', drawingId)).toBeDefined();
  });

  it('is refused when all data was replaced since', async () => {
    const { app, kafka } = await openWithKafka();
    act(app, (tx) => deleteConcepts(tx, [kafka.id]));
    const { revision } = await app.readTrash();
    await app.gateway.replaceAll(app.emptySnapshot());
    await expect(app.deleteForGood(revision)).rejects.toThrow('replaced');
  });
});

describe('texts and drawings that belong to nothing', () => {
  it('return to the concept they were written for', async () => {
    const { app, kafka, documentId } = await openWithKafka();
    act(app, (tx) => updateConcepts(tx, [kafka.id], { documentId: null }));
    await app.persistence.flush();
    await age();
    const { items } = await app.readOwnerless();
    expect(items).toMatchObject([{ id: documentId }]);
    expect(await app.adoptOwnerless(items[0]!)).toBe(kafka.id);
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
    const { items } = await app.readOwnerless();
    expect(items.map(({ id }) => id).toSorted()).toEqual(['doc_1', drawingId]);
    for (const item of items) await app.adoptOwnerless(item);
    const { concepts } = await stored(app);
    expect(concepts.map(({ title }) => title).toSorted()).toEqual([
      'Restored drawing',
      'Restored text',
    ]);
    expect((await app.readOwnerless()).items).toEqual([]);
  });
});
