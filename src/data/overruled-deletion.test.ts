import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFolder,
  createRelationship,
  createTableView,
  createTopic,
  deleteConcepts,
  deleteFolder,
  deleteRelationships,
  deleteTopic,
  markdownToBlocks,
  recordResult,
  renameFolder,
  updateConcepts,
  updateTopic,
  type Tx,
} from '@/domain';
import { openApp, resetBrowser, type App } from './testing-tabs';

/**
 * Something is deleted on a computer without a connection, and edited on another one afterwards. The later one of the
 * two counts, so it stays. Then everything that would have gone with it has to stay as well.
 */
beforeEach(resetBrowser);

const run = <T>(app: App, change: (tx: Tx) => T): T => app.transact({ label: 'Change' }, change);
const storedIn = async (app: App) => (await app.gateway.loadWorkspace())!.collections;

/** Two computers with Redis, which was practiced twice and is joined with Kafka. */
async function openTwoComputers() {
  const a = await openApp();
  const [redis, kafka] = [a.addConcept('Redis'), a.addConcept('Kafka')];
  const line = run(a, (tx) =>
    createRelationship(tx, { sourceId: redis.id, targetId: kafka.id, note: 'ghi chú' }),
  )!;
  run(a, (tx) => {
    for (const { id } of [redis, redis, kafka]) recordResult(tx, id, 'partly');
  });
  await a.persistence.flush();
  const b = await openApp({ on: 2 });
  return { a, b, redis, kafka, line };
}
type Setup = Pick<Awaited<ReturnType<typeof openTwoComputers>>, 'a' | 'b'>;

/** `a` deletes something, `b` edits it a moment later, and then `a` has a connection again. */
async function meet({ a, b }: Setup, deletes: () => void, edits: () => void): Promise<void> {
  a.control.isOffline = true;
  deletes();
  await new Promise((resolve) => setTimeout(resolve, 5));
  edits();
  await b.persistence.flush();
  a.control.isOffline = false;
  await a.persistence.flush();
  await b.checkNow();
}

describe('a deletion that was overruled', () => {
  it('leaves a concept with its lines and results', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, line } = setup;
    await meet(
      setup,
      () => run(a, (tx) => deleteConcepts(tx, [redis.id])),
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { missed: 'In-memory' })),
    );
    for (const { concepts, relationships, practiceResults } of [
      await storedIn(b),
      await storedIn(a),
    ]) {
      expect(concepts.find(({ id }) => id === redis.id)).toMatchObject({
        missed: 'In-memory',
        practiceCount: 2,
      });
      expect(relationships).toMatchObject([{ id: line.id, note: 'ghi chú' }]);
      expect(practiceResults).toHaveLength(3);
    }
    expect(a.useEntities.getState().practiceResults.size).toBe(3);
    expect(a.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('leaves the concept that its page leads to, which would have gone along', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis } = setup;
    const hash = run(a, (tx) => {
      const made = tx.get('concepts', redis.id)!;
      const along = { ...made, id: 'cpt_hash', title: 'Hash', practiceCount: 0, lastResult: null };
      tx.put('concepts', { ...along, practicedAt: null });
      return along;
    });
    const documentId = a.createDocument(redis.id, markdownToBlocks(`[Hash](/concepts/${hash.id})`));
    run(a, (tx) => updateConcepts(tx, [redis.id], { documentId }));
    await a.persistence.flush();
    await b.checkNow();
    const along = (await a.findOnlyUsedHere([redis.id]))();
    expect(along).toMatchObject([{ concept: { id: hash.id }, goes: true }]);
    await meet(
      setup,
      () => run(a, (tx) => deleteConcepts(tx, [redis.id, hash.id])),
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { missed: 'In-memory' })),
    );
    expect((await storedIn(b)).concepts.map(({ title }) => title).toSorted()).toEqual([
      'Hash',
      'Kafka',
      'Redis',
    ]);
  });

  it('leaves a folder with the folders and table views in it, and a topic with its concepts', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis } = setup;
    const { folder, topic } = run(a, (tx) => {
      const made = createFolder(tx, { name: 'Interview' })!;
      const inside = createFolder(tx, { name: 'System design', parentId: made.id })!;
      createTableView(tx, { folderId: inside.id, name: 'Khó 🔥' });
      const filed = createTopic(tx, { name: 'Storage' });
      updateConcepts(tx, [redis.id], { topicIds: [filed.id] });
      return { folder: made, topic: filed };
    });
    await a.persistence.flush();
    await b.checkNow();
    await meet(
      setup,
      () => {
        run(a, (tx) => deleteFolder(tx, folder.id));
        run(a, (tx) => deleteTopic(tx, topic.id));
      },
      () => {
        run(b, (tx) => renameFolder(tx, folder.id, 'Phỏng vấn'));
        run(b, (tx) => updateTopic(tx, topic.id, { color: 'red' }));
      },
    );
    const { folders, tableViews, topics, concepts } = await storedIn(b);
    expect(folders.map(({ name }) => name).toSorted()).toEqual(['Phỏng vấn', 'System design']);
    expect(tableViews).toMatchObject([{ name: 'Khó 🔥' }]);
    expect(topics).toMatchObject([{ id: topic.id, color: 'red' }]);
    expect(concepts.find(({ id }) => id === redis.id)?.topicIds).toEqual([topic.id]);
  });

  it('does not bring back what was deleted on its own before', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, line } = setup;
    await meet(
      setup,
      () => {
        run(a, (tx) => deleteRelationships(tx, [line.id]));
        run(a, (tx) => deleteConcepts(tx, [redis.id]));
      },
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { missed: 'In-memory' })),
    );
    const { concepts, relationships } = await storedIn(b);
    expect(concepts).toHaveLength(2);
    expect(relationships).toEqual([]);
  });

  it('still deletes everything else that was chosen with it', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, kafka } = setup;
    await meet(
      setup,
      () => run(a, (tx) => deleteConcepts(tx, [redis.id, kafka.id])),
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { missed: 'In-memory' })),
    );
    const { concepts, relationships, practiceResults } = await storedIn(b);
    expect(concepts).toMatchObject([{ id: redis.id, practiceCount: 2 }]);
    expect(relationships).toEqual([]);
    expect(practiceResults).toHaveLength(2);
    expect(a.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  });

  it('leaves everything as well when the computer was switched off in between', async () => {
    const { a, b, redis, line } = await openTwoComputers();
    a.control.isOffline = true;
    run(a, (tx) => deleteConcepts(tx, [redis.id]));
    a.persistence.secure();
    a.close();
    await new Promise((resolve) => setTimeout(resolve, 5));
    run(b, (tx) => updateConcepts(tx, [redis.id], { title: 'Redis 8' }));
    await b.persistence.flush();

    await (await openApp()).persistence.flush();
    const { concepts, relationships, practiceResults } = await storedIn(b);
    expect(concepts.find(({ id }) => id === redis.id)).toMatchObject({ title: 'Redis 8' });
    expect(relationships.map(({ id }) => id)).toEqual([line.id]);
    expect(practiceResults).toHaveLength(3);
  });

  it('gives back lines and results that were not saved yet, and keeps what was written elsewhere', async () => {
    const setup = await openTwoComputers();
    const { a, b, redis, kafka } = setup;
    await meet(
      setup,
      () => {
        const added = a.addConcept('Lua');
        run(a, (tx) => createRelationship(tx, { sourceId: added.id, targetId: redis.id }));
        run(a, (tx) => recordResult(tx, redis.id, 'good'));
        run(a, (tx) => deleteConcepts(tx, [redis.id]));
        run(a, (tx) => updateConcepts(tx, [kafka.id], { missed: 'Learned today' }));
      },
      () => run(b, (tx) => updateConcepts(tx, [redis.id], { missed: 'In-memory' })),
    );
    await vi.waitFor(async () => {
      const { concepts, relationships } = await storedIn(b);
      expect(relationships).toHaveLength(2);
      expect(concepts.find(({ id }) => id === kafka.id)?.missed).toBe('Learned today');
      expect(concepts.find(({ id }) => id === redis.id)).toMatchObject({
        missed: 'In-memory',
        practiceCount: 3,
        lastResult: 'good',
      });
    });
  });
});
