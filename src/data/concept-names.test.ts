import { beforeEach, describe, expect, it } from 'vitest';
import { makeConcept, updateConcepts } from '@/domain';
import { openApp, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

const names = ({ useEntities }: App) =>
  [...useEntities.getState().concepts.values()].map(({ title }) => title).toSorted();
const rename = (app: App, id: string, title: string) =>
  app.transact({ label: 'Rename' }, (tx) => updateConcepts(tx, [id], { title }));
const remove = (app: App, id: string) =>
  app.transact({ label: 'Delete' }, (tx) => tx.remove('concepts', id));

describe('two concepts with the same name', () => {
  it('cannot be made, and a new one gets a number behind its first line', async () => {
    const app = await openApp();
    for (const title of ['Kafka', ' KAFKA ', 'Kafka (2)', 'ma', 'má', 'A  b\nc', 'a B C']) {
      app.addConcept(title);
    }
    for (const title of ['Olympics (2024)', 'Olympics (2024)', '', '']) app.addConcept(title);
    expect(names(app)).toEqual(
      [
        'Kafka',
        'KAFKA (2)',
        'Kafka (3)',
        'ma',
        'má',
        'A  b\nc',
        'a B C (2)',
        'Olympics (2024)',
        'Olympics (2024) (2)',
        '',
        '',
      ].toSorted(),
    );
  });

  it('become one where words lead to a concept', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Kafka');
    const made = app.transact({ label: 'Make a concept' }, (tx) =>
      makeConcept(tx, { text: 'kafka', note: 'A log', pageOf: id }),
    );
    expect(made).toMatchObject({ concept: { id }, document: null, isNew: false });
    expect(names(app)).toEqual(['Kafka']);
  });

  it('do not come back by undo, redo or from the trash', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Kafka');
    remove(app, id);
    const other = app.addConcept('kafka');
    await app.persistence.flush();
    const { entries } = await app.readTrash();
    await app.restoreFromTrash(entries[0]!.step, 'Restore');
    expect(names(app)).toEqual(['Kafka (2)', 'kafka']);
    app.undo();
    expect(names(app)).toEqual(['kafka']);

    rename(app, other.id, 'Redis');
    const undoRename = app.undoHandle();
    app.addConcept('Kafka');
    expect(undoRename()).toMatchObject({ done: true });
    expect(names(app)).toEqual(['Kafka', 'kafka (2)']);
    expect(app.takeNumberedNames().map(({ title }) => title)).toEqual(['Kafka (2)', 'kafka (2)']);
  });

  it('that two computers have made end in the same way on both, and nothing waits for ever', async () => {
    const one = await openApp();
    await one.persistence.flush();
    const two = await openApp({ on: 2 });
    two.control.isOffline = true;
    one.addConcept('Kafka');
    const { id } = two.addConcept('kafka');
    two.addConcept('Kafka (2)');
    await one.persistence.flush();
    two.control.isOffline = false;
    expect(await two.persistence.flush()).toBe(true);
    await one.checkNow();
    expect(names(two)).toEqual(['Kafka', 'Kafka (2)', 'kafka (3)']);
    expect(names(one)).toEqual(names(two));
    expect(two.persistence.pending()).toEqual([]);
    expect(two.takeNumberedNames()).toEqual([{ id, wanted: 'kafka', title: 'kafka (3)' }]);

    // It is still a step that can be taken back.
    two.undo();
    expect(two.undo()).toMatchObject({ done: true });
    expect(names(two)).toEqual(['Kafka']);
  });

  it('that two tabs have left behind in a crash get different names', async () => {
    const tab = await openApp();
    const other = await openApp();
    tab.control.isOffline = true;
    other.control.isOffline = true;
    tab.addConcept('Kafka');
    other.addConcept('Kafka');
    tab.persistence.secure();
    other.persistence.secure();
    tab.close();
    other.close();
    const next = await openApp();
    expect(names(next)).toEqual(['Kafka', 'Kafka (2)']);
    expect(await next.persistence.flush()).toBe(true);
  });

  it('stay as they are when they were there before, until one is renamed', async () => {
    const app = await openApp();
    const [first, second] = [app.addConcept('Kafka'), app.addConcept('Redis')];
    app.transact({ label: 'As from a backup' }, (tx) => {
      tx.update('concepts', second.id, { title: 'Kafka' });
    });
    app.transact({ label: 'Edit' }, (tx) =>
      updateConcepts(tx, [second.id], { title: 'KAFKA', status: 'solid' }),
    );
    app.transact({ label: 'Delete both' }, (tx) => {
      for (const { id } of [first, second]) tx.remove('concepts', id);
    });
    app.undo();
    expect(names(app)).toEqual(['KAFKA', 'Kafka']);
  });
});
