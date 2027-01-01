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

  it('leave the steps before as they can be taken back', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Kafka');
    remove(app, id);
    await app.persistence.flush();
    const other = await openApp({ on: 2 });
    other.addConcept('Kafka');
    await other.persistence.flush();
    await app.checkNow();
    app.undo();
    expect(names(app)).toEqual(['Kafka', 'Kafka (2)']);
    expect(app.undo()).toMatchObject({ done: true });
    expect(names(app)).toEqual(['Kafka']);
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
    expect(two.takeNumberedNames()).toMatchObject([{ id, wanted: 'kafka', title: 'kafka (3)' }]);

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

describe('other names', () => {
  const callAlso = (app: App, id: string, otherNames: string[]) =>
    app.transact({ label: 'Other names' }, (tx) => updateConcepts(tx, [id], { otherNames }));
  const namesOfAll = ({ useEntities }: App) =>
    Object.fromEntries(
      [...useEntities.getState().concepts.values()].map((concept) => [
        concept.title,
        concept.otherNames,
      ]),
    );

  it('are taken like names, and a concept has each of its names once', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Kubernetes');
    callAlso(app, id, [' K8s ', '', 'k8S', 'kubernetes', 'Kube\nlet']);
    const other = app.addConcept('k8s');
    callAlso(app, other.id, ['KUBERNETES', 'Free']);
    expect(namesOfAll(app)).toEqual({ Kubernetes: ['K8s', 'Kube let'], 'k8s (2)': ['Free'] });

    rename(app, id, 'K8S');
    expect(namesOfAll(app)).toMatchObject({ K8S: ['Kube let'] });
    app.undo();
    expect(namesOfAll(app)).toMatchObject({ Kubernetes: ['K8s', 'Kube let'] });
  });

  it('are there again when the other computer has found another name for the concept', async () => {
    const one = await openApp();
    const { id } = one.addConcept('Kubernetes');
    callAlso(one, id, ['K8s']);
    await one.persistence.flush();
    const two = await openApp({ on: 2 });
    two.control.isOffline = true;
    rename(two, id, 'K8s');
    rename(one, id, 'Kube');
    await one.persistence.flush();
    two.control.isOffline = false;
    await two.persistence.flush();
    await one.checkNow();
    const [[title, others] = []] = Object.entries(namesOfAll(one));
    expect([title, ...(others ?? [])]).toContain('K8s');
    expect(namesOfAll(one)).toEqual(namesOfAll(two));
  });

  it('that two computers have added to one concept are all there', async () => {
    const one = await openApp();
    const { id } = one.addConcept('Kubernetes');
    callAlso(one, id, ['Borg', 'Kube']);
    await one.persistence.flush();
    const two = await openApp({ on: 2 });
    two.control.isOffline = true;
    callAlso(one, id, ['Borg', 'Kube', 'K8s']);
    callAlso(two, id, ['Kube', 'k8s', 'The cluster']);
    await one.persistence.flush();
    two.control.isOffline = false;
    expect(await two.persistence.flush()).toBe(true);
    await one.checkNow();
    expect(namesOfAll(two)).toEqual({ Kubernetes: ['Kube', 'K8s', 'The cluster'] });
    expect(namesOfAll(one)).toEqual(namesOfAll(two));
  });

  it('are given up when another concept has got the name before, and the step can still be taken back', async () => {
    const one = await openApp();
    const { id } = one.addConcept('Kubernetes');
    await one.persistence.flush();
    const two = await openApp({ on: 2 });
    two.control.isOffline = true;
    one.addConcept('K8s');
    callAlso(two, id, ['k8s', 'Kube']);
    await one.persistence.flush();
    two.control.isOffline = false;
    expect(await two.persistence.flush()).toBe(true);
    await one.checkNow();
    expect(namesOfAll(two)).toEqual({ Kubernetes: ['Kube'], K8s: [] });
    expect(namesOfAll(one)).toEqual(namesOfAll(two));
    expect(two.takeNumberedNames()).toEqual([
      { id, wanted: 'k8s', title: 'Kubernetes', isOther: true },
    ]);
    two.undo();
    expect(namesOfAll(two)).toEqual({ Kubernetes: [], K8s: [] });
  });

  it('do not come back from the trash when they are taken by then', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Kubernetes');
    callAlso(app, id, ['K8s', 'Kube']);
    remove(app, id);
    app.addConcept('k8s');
    await app.persistence.flush();
    const { entries } = await app.readTrash();
    await app.restoreFromTrash(entries[0]!.step, 'Restore');
    expect(namesOfAll(app)).toEqual({ k8s: [], Kubernetes: ['Kube'] });
  });
});
