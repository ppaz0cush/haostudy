import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteConcepts, updateConcepts } from '@/domain';
import { connect, runSql } from '../testing-server';
import { copyOn, openApp, openTab, resetBrowser, type App } from '../testing-tabs';
import type { CopyStore } from './copy';

beforeEach(resetBrowser);

/** Starts the app again on the same computer. `requests` tells what had to be loaded for it. */
async function start(copies: CopyStore = copyOn(1)) {
  const { createConnection, createServerGateway } = await openTab();
  const requests: string[] = [];
  const connection = connect((options) => {
    const { get, ...others } = createConnection(options);
    return {
      ...others,
      get: (path) => {
        requests.push(new URL(path, 'http://localhost').pathname.split('/').at(-1)!);
        return get(path);
      },
    };
  });
  const { collections, position } = (await createServerGateway(
    connection,
    copies,
  ).loadWorkspace())!;
  return { requests: requests.toSorted(), collections: inOrder(collections), position };
}

const inOrder = (collections: object) =>
  Object.fromEntries(
    Object.entries(collections).map(([name, records]: [string, { id: string }[]]) => [
      name,
      records.toSorted((a, b) => a.id.localeCompare(b.id)),
    ]),
  );
/** Starts, and waits until the copy is up to date. */
async function renewCopy(): Promise<void> {
  const { position } = await start();
  await vi.waitFor(async () => expect((await copyOn(1).read())?.position).toEqual(position));
}
const everythingOnTheServer = async ({ gateway }: App) =>
  inOrder((await gateway.loadWorkspace())!.collections);

describe('the copy of the workspace in this browser', () => {
  it('leaves only what has changed to be loaded', async () => {
    const app = await openApp();
    const redis = app.addConcept('Redis');
    const kafka = app.addConcept('Kafka');
    await app.persistence.flush();
    await renewCopy();

    app.transact({ label: 'Edit' }, (tx) => {
      updateConcepts(tx, [redis.id], { title: 'Redis Cluster' });
      deleteConcepts(tx, [kafka.id]);
    });
    app.addConcept('Valkey');
    await app.persistence.flush();
    const { requests, collections } = await start();
    expect(requests).toEqual(['changes', 'workspace']);
    expect(collections).toEqual(await everythingOnTheServer(app));
    expect(JSON.stringify(collections)).toContain('Redis Cluster');
  });

  it('contains nothing that is not saved yet', async () => {
    const app = await openApp({ fail: true });
    app.addConcept('Never saved');
    expect(await app.persistence.flush()).toBe(false);
    await renewCopy();
    expect(JSON.stringify(await copyOn(1).read())).not.toContain('Never saved');
  });

  it.each<[string, (app: App) => Promise<unknown>]>([
    ['all data was replaced', ({ gateway, emptySnapshot }) => gateway.replaceAll(emptySnapshot())],
    [
      'it was deleted for good',
      async ({ gateway, emptySnapshot }) => {
        const { id } = (await gateway.loadWorkspace())!;
        await gateway.replaceAll(emptySnapshot());
        await gateway.deleteKept(id);
      },
    ],
    [
      'the database was set back, and something else has happened since',
      async () => {
        await renewCopy();
        await runSql("UPDATE workspaces SET head = 'other'");
        await runSql("UPDATE changes SET batch_id = 'other'");
      },
    ],
    [
      'the server does not know any more what has changed',
      async () => {
        await runSql('DELETE FROM changes');
        await runSql('UPDATE workspaces SET log_revision = revision, log_head = head');
      },
    ],
  ])('is not used when %s', async (_, happen) => {
    const app = await openApp();
    await vi.waitFor(async () => expect(await copyOn(1).read()).not.toBeNull());
    app.addConcept('Redis');
    await app.persistence.flush();
    await happen(app);
    const { requests, collections } = await start();
    expect(requests).toContain('concepts');
    expect(collections).toEqual(await everythingOnTheServer(app));
  });

  it('is made again once a day, so that a mistake in it does not last', async () => {
    const app = await openApp();
    app.addConcept('Redis');
    await app.persistence.flush();
    const { id, position, collections } = (await app.gateway.loadWorkspace())!;
    const yesterday = Date.now() - 25 * 60 * 60_000;
    const wrong = { ...collections, concepts: [] };
    await copyOn(1).write({ id, position, collections: wrong, loadedAt: yesterday });
    await start();
    await vi.waitFor(async () =>
      expect((await copyOn(1).read())?.collections.concepts).toHaveLength(1),
    );
  });

  it('is no reason not to start when it cannot be read, or lacks something', async () => {
    const app = await openApp();
    app.addConcept('Redis');
    await app.persistence.flush();
    await renewCopy();
    const complete = (await copyOn(1).read())!;
    const { questions: _, ...collections } = complete.collections;
    const damaged: (() => Promise<unknown>)[] = [
      () => Promise.reject(new Error('Damaged')),
      async () => ({}),
      async () => ({ ...complete, position: undefined }),
      async () => ({ ...complete, collections }),
    ];
    for (const read of damaged) {
      const started = await start({ ...copyOn(1), read: read as CopyStore['read'] });
      expect(started.collections).toEqual(await everythingOnTheServer(app));
    }
  });
});
