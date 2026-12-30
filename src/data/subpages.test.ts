import { beforeEach, describe, expect, it } from 'vitest';
import {
  createBoard,
  createSavedView,
  createSubpage,
  deleteConcepts,
  deleteSubpage,
  EMPTY_CONCEPT_FILTER,
  moveSubpage,
  putOnSubpages,
  updateSubpage,
  type Id,
  type Subpage,
  type Tx,
} from '@/domain';
import { runSql } from './testing-server';
import { openApp, resetBrowser, type App } from './testing-tabs';

/** Pages in Knowledge, Questions and Boards, on two computers, in the trash and in backups. */
beforeEach(resetBrowser);

const run = <T>(app: App, change: (tx: Tx) => T): T => app.transact({ label: 'Change' }, change);
const add = (app: App, name: string, parentId: Id | null = null): Subpage =>
  run(app, (tx) => createSubpage(tx, { name, scope: 'concepts', parentId }))!;
const layout = {
  display: 'table' as const,
  sorting: [],
  hiddenColumns: [],
  columnOrder: [],
  columnWidths: {},
  groupBy: null,
};
const addView = (app: App, subpage: Subpage) =>
  run(app, (tx) =>
    createSavedView(tx, {
      scope: 'concepts',
      name: `Weak ${subpage.name}`,
      filter: EMPTY_CONCEPT_FILTER,
      layout,
      subpageIds: [subpage.id],
    }),
  );
const stored = async (app: App) => (await app.gateway.loadWorkspace())!.collections;
/** What is in what, by name. */
const tree = (subpages: Iterable<Subpage>) => {
  const all = [...subpages];
  return Object.fromEntries(
    all.map(({ name, parentId }) => [name, all.find(({ id }) => id === parentId)?.name ?? null]),
  );
};
const shown = (app: App) => tree(app.useEntities.getState().subpages.values());
const pagesOf = (app: App, id: Id) => app.useEntities.getState().concepts.get(id)?.subpageIds;

/** Java with Concurrency in it. Each has a view, and the thread pool is on both. */
async function openTwoComputers() {
  const a = await openApp();
  const java = add(a, 'Java');
  const concurrency = add(a, 'Concurrency', java.id);
  const pool = a.addConcept('Thread pool');
  run(a, (tx) => putOnSubpages(tx, 'concepts', [pool.id], { add: [java.id, concurrency.id] }));
  addView(a, java);
  addView(a, concurrency);
  await a.persistence.flush();
  const b = await openApp({ on: 2 });
  return { a, b, java, concurrency, pool };
}

/** `a` changes something without a connection, `b` something else a moment later, and then `a` is back. */
async function meet(a: App, b: App, first: () => void, second: () => void): Promise<void> {
  a.control.isOffline = true;
  first();
  await new Promise((resolve) => setTimeout(resolve, 5));
  second();
  await b.persistence.flush();
  a.control.isOffline = false;
  await a.persistence.flush();
  await b.checkNow();
  for (const app of [a, b]) {
    expect(app.useSaveStatus.getState()).toMatchObject({ phase: 'saved', unsaved: 0 });
  }
  expect(shown(a)).toEqual(shown(b));
}

describe('two computers', () => {
  it('put the same concept on different pages, and it is on all of them', async () => {
    const { a, b, java, concurrency, pool } = await openTwoComputers();
    const [memory, streams] = [add(a, 'Memory'), add(a, 'Streams')];
    await a.persistence.flush();
    await b.checkNow();
    await meet(
      a,
      b,
      () =>
        run(a, (tx) =>
          putOnSubpages(tx, 'concepts', [pool.id], { add: [memory.id], remove: [java.id] }),
        ),
      () => run(b, (tx) => putOnSubpages(tx, 'concepts', [pool.id], { add: [streams.id] })),
    );
    for (const app of [a, b]) {
      expect(new Set(pagesOf(app, pool.id))).toEqual(
        new Set([concurrency.id, memory.id, streams.id]),
      );
    }
  });

  it('put two pages into each other, and both are still there', async () => {
    const { a, b } = await openTwoComputers();
    const [memory, streams] = [add(a, 'Memory'), add(a, 'Streams')];
    await a.persistence.flush();
    await b.checkNow();
    await meet(
      a,
      b,
      () => run(a, (tx) => moveSubpage(tx, memory.id, streams.id)),
      () => run(b, (tx) => moveSubpage(tx, streams.id, memory.id)),
    );
    expect(shown(a)).toEqual({ Java: null, Concurrency: 'Java', Memory: null, Streams: 'Memory' });
  });

  it('delete a page and put a concept or a page into it at the same time', async () => {
    const { a, b, java } = await openTwoComputers();
    const redis = b.addConcept('Redis');
    await meet(
      a,
      b,
      () => {
        run(a, (tx) =>
          putOnSubpages(tx, 'concepts', [a.addConcept('Heap').id], { add: [java.id] }),
        );
        add(a, 'Memory', java.id);
      },
      () => {
        run(b, (tx) => putOnSubpages(tx, 'concepts', [redis.id], { add: [java.id] }));
        run(b, (tx) => deleteSubpage(tx, java.id));
      },
    );
    expect(shown(a)).toEqual({ Memory: null });
    const { concepts } = await stored(a);
    expect(concepts.map(({ title }) => title).toSorted()).toEqual(['Heap', 'Redis', 'Thread pool']);
    expect(concepts.flatMap(({ subpageIds }) => subpageIds)).toEqual([]);
  });

  it('delete a page and rename it afterwards, and it stays with all that was on it', async () => {
    const { a, b, java, concurrency, pool } = await openTwoComputers();
    await meet(
      a,
      b,
      () => run(a, (tx) => deleteSubpage(tx, java.id)),
      () => run(b, (tx) => updateSubpage(tx, java.id, { name: 'Java 25' })),
    );
    expect(shown(b)).toEqual({ 'Java 25': null, Concurrency: 'Java 25' });
    expect(new Set(pagesOf(b, pool.id))).toEqual(new Set([java.id, concurrency.id]));
    expect((await stored(b)).savedViews).toHaveLength(2);
  });
});

describe('the trash', () => {
  it('gives back a page with the ones in it, their views and what was on them', async () => {
    const { a, java, concurrency, pool } = await openTwoComputers();
    run(a, (tx) => deleteSubpage(tx, java.id));
    expect(await stored(a).then(({ concepts }) => concepts)).toHaveLength(1);
    const { entries } = await a.readTrash();
    expect(entries).toMatchObject([
      { deleted: { subpages: 2, savedViews: 2 }, changed: { concepts: 1 }, itemCount: 2 },
    ]);
    expect(await a.restoreFromTrash(entries[0]!.step, 'Restore')).toMatchObject({
      restored: { subpages: 2, savedViews: 2 },
      incomplete: {},
      lostLinks: 0,
    });
    await a.persistence.flush();
    const { subpages, savedViews, concepts } = await stored(a);
    expect(tree(subpages)).toEqual({ Java: null, Concurrency: 'Java' });
    expect(new Set(savedViews.flatMap(({ subpageIds }) => subpageIds))).toEqual(
      new Set([java.id, concurrency.id]),
    );
    expect(new Set(concepts[0]!.subpageIds)).toEqual(new Set([java.id, concurrency.id]));
    expect(pagesOf(a, pool.id)).toHaveLength(2);
  });

  it('puts a page back into its place that another computer has created meanwhile', async () => {
    const { a, b, java } = await openTwoComputers();
    await meet(
      a,
      b,
      () => run(a, (tx) => deleteSubpage(tx, java.id)),
      () => add(b, 'Memory', java.id),
    );
    expect(shown(a)).toEqual({ Memory: null });
    const { entries } = await a.readTrash();
    await a.restoreFromTrash(entries[0]!.step, 'Restore');
    expect(shown(a)).toEqual({ Java: null, Concurrency: 'Java', Memory: 'Java' });
  });

  it('says so when a page returns without the one that it was in', async () => {
    const { a, java, concurrency } = await openTwoComputers();
    run(a, (tx) => deleteSubpage(tx, concurrency.id));
    await a.persistence.flush();
    run(a, (tx) => deleteSubpage(tx, java.id));
    const { entries } = await a.readTrash();
    const result = await a.restoreFromTrash(entries[1]!.step, 'Restore');
    expect(result).toMatchObject({ restored: { subpages: 1 }, lostLinks: 1 });
    expect(shown(a)).toEqual({ Concurrency: null });
  });
});

it('undo brings back a deleted page, and takes away a new one only while nothing is on it', async () => {
  const { a, b, java, pool } = await openTwoComputers();
  run(a, (tx) => deleteSubpage(tx, java.id));
  a.undo();
  expect(shown(a)).toEqual({ Java: null, Concurrency: 'Java' });
  expect(pagesOf(a, pool.id)).toHaveLength(2);

  const memory = add(a, 'Memory');
  a.undo();
  expect(shown(a)).not.toHaveProperty('Memory');
  a.redo();
  expect(a.useEntities.getState().subpages.has(memory.id)).toBe(true);

  await a.persistence.flush();
  await b.checkNow();
  run(b, (tx) => putOnSubpages(tx, 'concepts', [pool.id], { add: [memory.id] }));
  await b.persistence.flush();
  await a.checkNow();
  a.undo();
  expect(shown(a)).toHaveProperty('Memory');
});

it('a backup with more pages than fit into one request is restored, whatever their order', async () => {
  const a = await openApp();
  const parents = run(a, (tx) =>
    Array.from({ length: 20 }, (_, index) =>
      createSubpage(tx, { name: `P${index}`, scope: 'concepts', parentId: null })!,
    ),
  );
  run(a, (tx) => {
    for (let index = 0; index < 500; index++) {
      createSubpage(tx, {
        name: `C${index}`,
        scope: 'concepts',
        parentId: parents[index % 20]!.id,
      });
    }
  });
  await a.persistence.flush();
  const snapshot = await a.gateway.exportAll();
  snapshot.collections.subpages.sort((x, y) => (x.parentId ? 0 : 1) - (y.parentId ? 0 : 1));
  await a.gateway.replaceAll(snapshot);
  expect(tree((await stored(a)).subpages)).toEqual(tree(snapshot.collections.subpages));
});

it('a page can be deleted after the version before this one has deleted what was on it', async () => {
  const { java, pool } = await openTwoComputers();
  // That version does not know the lists, so it leaves their rows behind.
  await runSql(`DELETE FROM concepts WHERE id = '${pool.id}'`);
  await runSql('DELETE FROM saved_views');
  // One that has no copy of the records from before.
  const c = await openApp({ on: 3 });
  expect(c.useEntities.getState().concepts.has(pool.id)).toBe(false);
  run(c, (tx) => deleteSubpage(tx, java.id));
  await c.persistence.flush();
  expect(c.useSaveStatus.getState()).toMatchObject({ phase: 'saved', refused: 0 });
  expect((await stored(c)).subpages).toEqual([]);
  expect(await runSql('SELECT * FROM concept_subpages')).toEqual([]);
});

it('deleting a concept takes it off its pages', async () => {
  const { a, pool } = await openTwoComputers();
  run(a, (tx) => deleteConcepts(tx, [pool.id]));
  await a.persistence.flush();
  expect(await runSql('SELECT * FROM concept_subpages')).toEqual([]);
});

it('questions and boards have pages of their own, which come back with what was on them', async () => {
  const a = await openApp();
  const why = a.addQuestion('Why Java?');
  const { questions, boards, board } = run(a, (tx) => ({
    questions: createSubpage(tx, { name: 'Java', scope: 'questions', parentId: null })!,
    boards: createSubpage(tx, { name: 'Java', scope: 'boards', parentId: null })!,
    board: createBoard(tx, { name: 'Overview' }),
  }));
  run(a, (tx) => {
    putOnSubpages(tx, 'questions', [why.id], { add: [questions.id, boards.id] });
    putOnSubpages(tx, 'boards', [board.id], { add: [boards.id] });
    // A page for questions cannot be in one for boards.
    expect(moveSubpage(tx, questions.id, boards.id)).toBe(false);
  });
  await a.persistence.flush();
  const pages = async () => {
    const all = await stored(a);
    return [all.questions[0]!.subpageIds, all.boards[0]!.subpageIds];
  };
  expect(await pages()).toEqual([[questions.id], [boards.id]]);

  for (const { id } of [questions, boards]) {
    run(a, (tx) => deleteSubpage(tx, id));
    await a.persistence.flush();
  }
  expect(await pages()).toEqual([[], []]);
  const { entries } = await a.readTrash();
  expect(entries.map(({ changed }) => changed)).toEqual([{ boards: 1 }, { questions: 1 }]);
  for (const { step } of entries) await a.restoreFromTrash(step, 'Restore');
  await a.persistence.flush();
  expect(await pages()).toEqual([[questions.id], [boards.id]]);
});
