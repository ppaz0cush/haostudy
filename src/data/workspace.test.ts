import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_RELATIONSHIP_TYPE_ID, markdownToBlocks, updateConcepts } from '@/domain';
import type { DataGateway, StorageChange } from './gateway/types';
import type { Migration } from './migrations';

/** Every test starts like a freshly opened tab: new module state, same browser storage. */
async function openTab() {
  vi.resetModules();
  const [data, testing, sync, { createIndexedDbGateway }] = await Promise.all([
    import('./index'),
    import('./testing'),
    import('./tab-sync'),
    import('./gateway/indexeddb'),
  ]);
  return { ...data, ...testing, ...sync, createIndexedDbGateway };
}

let database = 0;
const nextDatabase = () => `test-${++database}`;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('window', {
    addEventListener: () => {},
    location: { reload: () => {} },
    localStorage,
  });
});

const failingWrites = (gateway: DataGateway): DataGateway => ({
  ...gateway,
  applyChanges: () => Promise.reject(new Error('disk full')),
});

describe('workspace', () => {
  it('is created once and keeps changes across restarts', async () => {
    const name = nextDatabase();
    const first = await openTab();
    let created = 0;
    const createInitialWorkspace = async () => {
      created++;
      return first.emptySnapshot();
    };
    await first.startWorkspace({
      gateway: first.createIndexedDbGateway({ name }),
      createInitialWorkspace,
    });
    const concept = first.addConcept('Redis');
    first.saveDocument('doc_1', markdownToBlocks('Hello **world**'));
    expect(await first.persistence.flush()).toBe(true);

    const second = await openTab();
    await second.startWorkspace({
      gateway: second.createIndexedDbGateway({ name }),
      createInitialWorkspace,
    });
    expect(created).toBe(1);
    expect(second.useEntities.getState().concepts.get(concept.id)?.title).toBe('Redis');
    expect(second.useEntities.getState().relationshipTypes.has(FALLBACK_RELATIONSHIP_TYPE_ID)).toBe(
      true,
    );
    await second.loadDocument('doc_1');
    expect(second.getCachedDocument('doc_1')?.plainText).toBe('Hello world');
  });

  it('recovers changes that could not be saved before the tab was closed', async () => {
    const name = nextDatabase();
    const first = await openTab();
    const createInitialWorkspace = async () => first.emptySnapshot();
    const gateway = first.createIndexedDbGateway({ name });
    await first.startWorkspace({ gateway, createInitialWorkspace });
    const redis = first.addConcept('Redis');
    await first.persistence.flush();

    const offline = await openTab();
    await offline.startWorkspace({
      gateway: failingWrites(offline.createIndexedDbGateway({ name })),
      createInitialWorkspace,
    });
    offline.transact({ label: 'Rename' }, (tx) =>
      updateConcepts(tx, [redis.id], { title: 'Redis 8' }),
    );
    const added = offline.addConcept('Valkey');
    offline.saveDocument('doc_1', markdownToBlocks('Unsaved note'));
    expect(await offline.persistence.flush()).toBe(false);
    expect(offline.useSaveStatus.getState()).toMatchObject({ phase: 'error', error: 'disk full' });

    const recovered = await openTab();
    await recovered.startWorkspace({
      gateway: recovered.createIndexedDbGateway({ name }),
      createInitialWorkspace,
    });
    expect(recovered.useEntities.getState().concepts.get(redis.id)?.title).toBe('Redis 8');
    expect(recovered.useEntities.getState().concepts.get(added.id)?.title).toBe('Valkey');
    // The recovered document is shown even before it is stored; the stored one would be older.
    await recovered.loadDocument('doc_1');
    expect(recovered.getCachedDocument('doc_1')?.plainText).toBe('Unsaved note');
    await recovered.persistence.flush();
    expect(Object.keys(localStorage).filter((key) => key.includes('unsaved'))).toEqual([]);
  });

  it('writes a batch completely or not at all', async () => {
    const tab = await openTab();
    const gateway = tab.createIndexedDbGateway({ name: nextDatabase() });
    await gateway.replaceAll(tab.emptySnapshot());
    const good = { table: 'concepts', id: 'a', value: { id: 'a' } };
    const uncloneable = { table: 'boards', id: 'b', value: { id: 'b', broken: () => {} } };
    await expect(
      gateway.applyChanges([good, uncloneable] as unknown as StorageChange[]),
    ).rejects.toThrow();
    expect((await gateway.loadWorkspace())?.concepts).toEqual([]);
  });
});

describe('schema evolution', () => {
  const addAliases: Migration = {
    version: 2,
    description: 'Concepts have aliases',
    tables: { concepts: (concept: object) => ({ ...concept, aliases: [] }) },
  };

  it('upgrades an existing database and keeps its data', async () => {
    const tab = await openTab();
    const name = nextDatabase();
    const old = tab.createIndexedDbGateway({ name, migrations: [] });
    await old.replaceAll(tab.emptySnapshot({ concepts: [{ id: 'a', title: 'Redis' } as never] }));
    const upgraded = tab.createIndexedDbGateway({ name, migrations: [addAliases] });
    expect((await upgraded.loadWorkspace())?.concepts).toEqual([
      { id: 'a', title: 'Redis', aliases: [] },
    ]);
  });

  it('upgrades backups with the same migration', async () => {
    const tab = await openTab();
    const { migrateSnapshot } = await import('./migrations');
    const snapshot = tab.emptySnapshot({ concepts: [{ id: 'a' } as never] });
    expect(migrateSnapshot(snapshot, 1, [addAliases]).collections.concepts).toEqual([
      { id: 'a', aliases: [] },
    ]);
    expect(migrateSnapshot(snapshot, 2, [addAliases]).collections.concepts).toEqual([{ id: 'a' }]);
  });
});

describe('backup', () => {
  it('contains everything, including files and unsaved changes, and can be read back', async () => {
    const tab = await openTab();
    const gateway = failingWrites(tab.createIndexedDbGateway({ name: nextDatabase() }));
    await tab.startWorkspace({ gateway, createInitialWorkspace: async () => tab.emptySnapshot() });
    const concept = tab.addConcept('Redis');
    tab.saveDocument('doc_1', markdownToBlocks('Note'));
    tab.addAttachment(new File([new Uint8Array([1, 2, 255])], 'a.png', { type: 'image/png' }));

    const restored = await tab.readBackup(await tab.createBackup());
    expect(restored.collections.concepts).toEqual([concept]);
    expect(restored.documents[0]?.plainText).toBe('Note');
    const [file] = restored.attachments;
    expect(file).toMatchObject({ name: 'a.png', mimeType: 'image/png' });
    expect([...new Uint8Array(await file!.blob.arrayBuffer())]).toEqual([1, 2, 255]);
  });

  it('explains why a file cannot be restored', async () => {
    const tab = await openTab();
    await expect(tab.readBackup(new Blob(['{}']))).rejects.toThrow('not a HaoStudy backup');
    const backup = {
      app: 'haostudy',
      schemaVersion: 1,
      exportedAt: '',
      collections: { topics: [{ id: 'top_1', name: 7 }] },
      documents: [],
      attachments: [],
    };
    await expect(tab.readBackup(new Blob([JSON.stringify(backup)]))).rejects.toThrow(
      /topics #1, name/,
    );
    await expect(
      tab.readBackup(new Blob([JSON.stringify({ ...backup, schemaVersion: 99 })])),
    ).rejects.toThrow('newer version');
  });
});

describe('changes from another tab', () => {
  it('are shown without being saved again, and merge with unsaved local edits', async () => {
    const tab = await openTab();
    const gateway = tab.createIndexedDbGateway({ name: nextDatabase() });
    await tab.startWorkspace({ gateway, createInitialWorkspace: async () => tab.emptySnapshot() });
    const redis = tab.addConcept('Redis');
    const kafka = tab.addConcept('Kafka');
    await tab.persistence.flush();

    tab.transact({ label: 'Rename' }, (tx) => updateConcepts(tx, [redis.id], { title: 'Redis 8' }));
    tab.applyRemoteChanges([
      { table: 'concepts', id: redis.id, value: { ...redis, description: 'theirs' } },
      { table: 'concepts', id: kafka.id, value: null },
    ]);
    const { concepts } = tab.useEntities.getState();
    expect(concepts.get(redis.id)).toMatchObject({ title: 'Redis 8', description: 'theirs' });
    expect(concepts.has(kafka.id)).toBe(false);
    expect(tab.persistence.pending()).toHaveLength(1);

    await tab.persistence.flush();
    const stored = (await gateway.loadWorkspace())?.concepts ?? [];
    expect(stored.toSorted((a, b) => b.title.localeCompare(a.title))).toMatchObject([
      { title: 'Redis 8', description: 'theirs' },
      { title: 'Kafka' },
    ]);
  });
});

describe('replacing and cleaning up', () => {
  it('keeps replaced data aside, including unsaved changes, and can bring it back', async () => {
    const name = nextDatabase();
    const open = async () => {
      const tab = await openTab();
      await tab.startWorkspace({
        gateway: tab.createIndexedDbGateway({ name }),
        previous: tab.createIndexedDbGateway({ name: `${name}-previous` }),
        createInitialWorkspace: async () => tab.emptySnapshot(),
      });
      const titles = () =>
        [...tab.useEntities.getState().concepts.values()].map((concept) => concept.title);
      return { ...tab, titles };
    };
    const first = await open();
    first.addConcept('Years of knowledge');
    await first.replaceWorkspace(first.emptySnapshot());

    const second = await open();
    expect(second.titles()).toEqual([]);
    expect(second.useReplacedAt.getState().at).not.toBeNull();
    second.addConcept('Something else');
    await second.bringBackPreviousWorkspace();

    const third = await open();
    expect(third.titles()).toEqual(['Years of knowledge']);
    await third.bringBackPreviousWorkspace();
    expect((await open()).titles()).toEqual(['Something else']);
  });

  it('finds and deletes only content that nothing refers to', async () => {
    const tab = await openTab();
    const gateway = tab.createIndexedDbGateway({ name: nextDatabase() });
    await tab.startWorkspace({ gateway, createInitialWorkspace: async () => tab.emptySnapshot() });
    const image = (id: string) => ({
      id: `block-${id}`,
      type: 'image',
      props: { url: `attachment:${id}` },
      children: [],
    });
    const createdAt = '2026-01-01T00:00:00.000Z';
    const file = (id: string) =>
      ({ table: 'attachments', id, value: { id, createdAt, blob: new Blob() } }) as never;
    await gateway.applyChanges([file('att_used'), file('att_unused')]);
    tab.saveDocument('doc_used', [image('att_used')]);
    tab.saveDocument('doc_unused', [image('att_unused')]);
    tab.addConcept('Redis', { documentId: 'doc_used' });
    await tab.persistence.flush();

    // Something written just now may belong to another tab's unsaved concept.
    expect((await tab.findUnusedContent()).documentIds).toEqual([]);
    const unused = await tab.findUnusedContent(Date.now() + 2 * 60 * 60_000);
    expect(unused).toEqual({ documentIds: ['doc_unused'], attachmentIds: ['att_unused'] });
    await tab.deleteUnusedContent(unused);
    expect(await gateway.getDocument('doc_unused')).toBeUndefined();
    expect(await gateway.getDocument('doc_used')).toBeDefined();
  });
});
