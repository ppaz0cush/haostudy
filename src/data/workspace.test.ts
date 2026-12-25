import { beforeEach, describe, expect, it } from 'vitest';
import {
  createSavedView,
  EMPTY_CONCEPT_FILTER,
  EMPTY_QUESTION_FILTER,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  markdownToBlocks,
  updateConcepts,
} from '@/domain';
import type { DataGateway } from './gateway/types';
import { MIGRATIONS, type Migration } from './migrations';
import { nextDatabase, openApp, openTab, resetBrowser } from './testing-tabs';

beforeEach(resetBrowser);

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
    const good = { table: 'concepts', id: 'a', value: { id: 'a' }, at: '' };
    const uncloneable = { table: 'boards', id: 'b', value: { id: 'b', broken: () => {} }, at: '' };
    await expect(gateway.applyChanges([good, uncloneable] as never)).rejects.toThrow();
    expect((await gateway.loadWorkspace())?.collections.concepts).toEqual([]);
  });
});

describe('schema evolution', () => {
  const addAliases: Migration = {
    version: 99,
    description: 'Concepts have aliases',
    tables: { concepts: (concept: object) => ({ ...concept, aliases: [] }) },
  };

  it('upgrades an existing database and keeps its data', async () => {
    const tab = await openTab();
    const name = nextDatabase();
    const old = tab.createIndexedDbGateway({ name });
    await old.replaceAll(tab.emptySnapshot({ concepts: [{ id: 'a', title: 'Redis' } as never] }));
    const upgraded = tab.createIndexedDbGateway({ name, migrations: [...MIGRATIONS, addAliases] });
    expect((await upgraded.loadWorkspace())?.collections.concepts).toEqual([
      { id: 'a', title: 'Redis', aliases: [] },
    ]);
  });

  it('adopts a database from before workspaces had an id', async () => {
    const name = nextDatabase();
    const { Dexie } = await import('dexie');
    const db = new Dexie(name);
    const tables = Object.keys((await openTab()).emptySnapshot().collections);
    db.version(1).stores({
      ...Object.fromEntries([...tables, 'documents', 'attachments'].map((table) => [table, 'id'])),
      meta: 'key',
    });
    await db.table('concepts').put({ id: 'a', title: 'Years of knowledge' });
    await db.table('meta').put({ key: 'initialized', at: '' });
    db.close();
    const app = await openApp(name);
    expect([...app.useEntities.getState().concepts.values()]).toMatchObject([
      { title: 'Years of knowledge' },
    ]);
  });

  it('adds the note about dates set by hand to databases, backups and journals', async () => {
    const tab = await openTab();
    const { migrateRecord, migrateSnapshot } = await import('./migrations');
    const migrations = MIGRATIONS.filter(({ version }) => version < 3);
    const old = { id: 'a', title: 'Years of knowledge' } as never;
    const name = nextDatabase();
    const before = tab.createIndexedDbGateway({ name, migrations });
    await before.replaceAll(
      tab.emptySnapshot({ concepts: [old], questions: [old], boards: [old] }),
    );
    const upgraded = expect.objectContaining({
      id: 'a',
      title: 'Years of knowledge',
      datesSetAt: null,
    });
    const { collections } = (await tab.createIndexedDbGateway({ name }).loadWorkspace())!;
    for (const table of ['concepts', 'questions', 'boards'] as const) {
      expect(collections[table]).toEqual([upgraded]);
      expect(migrateRecord(table, old, 1)).toEqual(upgraded);
    }
    const backup = migrateSnapshot(tab.emptySnapshot({ concepts: [old] }), 1);
    expect(backup.collections.concepts).toEqual([upgraded]);
    // A new record can end up in data that was put aside by an older version.
    const recent = { id: 'a', datesSetAt: '2026-01-01T00:00:00.000Z' };
    expect(migrateRecord('concepts', recent, 1)).toEqual(recent);
  });

  it('adds an empty note to questions in databases, backups and journals', async () => {
    const tab = await openTab();
    const { migrateRecord, migrateSnapshot } = await import('./migrations');
    const old = { id: 'a', title: 'Why?', datesSetAt: null } as never;
    const upgraded = expect.objectContaining({
      id: 'a',
      title: 'Why?',
      datesSetAt: null,
      note: '',
    });
    const name = nextDatabase();
    const migrations = MIGRATIONS.filter(({ version }) => version < 4);
    const before = tab.createIndexedDbGateway({ name, migrations });
    await before.replaceAll(tab.emptySnapshot({ questions: [old] }));
    const after = await tab.createIndexedDbGateway({ name }).loadWorkspace();
    expect(after?.collections.questions).toEqual([upgraded]);
    const backup = migrateSnapshot(tab.emptySnapshot({ questions: [old] }), 3);
    expect(backup.collections.questions).toEqual([upgraded]);
    expect(migrateRecord('questions', old, 3)).toEqual(upgraded);
    const recent = { id: 'a', note: 'Forgot the expiry' };
    expect(migrateRecord('questions', recent, 3)).toMatchObject(recent);
  });

  it('renames the statuses and forgets the difficulty in databases, backups and journals', async () => {
    const tab = await openTab();
    const { migrateRecord, migrateSnapshot } = await import('./migrations');
    const withStatus = (status: string) => ({ id: status, status });
    const old = {
      concepts: ['learning', 'needs-review', 'not-started', 'solid'].map(withStatus),
      savedViews: [
        {
          id: 'a',
          filter: { text: '', statuses: ['not-started', 'needs-review'] },
          layout: { sorting: [{ id: 'status', desc: false }], groupBy: 'status' },
        },
        {
          id: 'b',
          filter: { text: 'cache', difficulties: ['hard'] },
          layout: {
            sorting: [
              { id: 'difficulty', desc: true },
              { id: 'title', desc: false },
            ],
            hiddenColumns: ['difficulty', 'note'],
            columnOrder: ['title', 'difficulty', 'note'],
            columnWidths: { difficulty: 80, note: 200 },
            groupBy: 'difficulty',
          },
        },
      ],
    } as never;
    const upgraded = {
      concepts: [
        { id: 'learning', status: 'learning' },
        { id: 'needs-review', status: 'editing' },
        { id: 'not-started', status: 'new' },
        { id: 'solid', status: 'solid' },
      ],
      savedViews: [
        {
          id: 'a',
          filter: { text: '', statuses: ['new', 'editing'] },
          layout: {
            sorting: [{ id: 'status', desc: false }],
            hiddenColumns: [],
            columnOrder: [],
            columnWidths: {},
            groupBy: 'status',
          },
        },
        {
          id: 'b',
          filter: { text: 'cache' },
          layout: {
            sorting: [{ id: 'title', desc: false }],
            hiddenColumns: ['note'],
            columnOrder: ['title', 'note'],
            columnWidths: { note: 200 },
            groupBy: null,
          },
        },
      ],
    };
    const name = nextDatabase();
    const migrations = MIGRATIONS.filter(({ version }) => version < 5);
    const before = tab.createIndexedDbGateway({ name, migrations });
    await before.replaceAll(tab.emptySnapshot(old));
    const stored = await tab.createIndexedDbGateway({ name }).loadWorkspace();
    expect(stored?.collections).toMatchObject(upgraded);
    expect(migrateSnapshot(tab.emptySnapshot(old), 4).collections).toMatchObject(upgraded);
    const [review] = (old as { concepts: object[] }).concepts.slice(1);
    expect(migrateRecord('concepts', review!, 4)).toEqual(upgraded.concepts[1]);
  });

  it('gives questions the status "new" in databases and journals', async () => {
    const tab = await openTab();
    const { migrateRecord } = await import('./migrations');
    const old = { id: 'a', title: 'Why?', confidence: 5 };
    const name = nextDatabase();
    const migrations = MIGRATIONS.filter(({ version }) => version < 6);
    const before = tab.createIndexedDbGateway({ name, migrations });
    await before.replaceAll(tab.emptySnapshot({ questions: [old as never] }));
    const after = await tab.createIndexedDbGateway({ name }).loadWorkspace();
    expect(after?.collections.questions).toEqual([{ ...old, status: 'new' }]);
    const recent = { id: 'a', status: 'editing' };
    expect(migrateRecord('questions', recent, 5)).toEqual(recent);
  });

  it('restores a backup from before questions had a status', async () => {
    const app = await openApp(nextDatabase());
    app.addQuestion('Why?', { confidence: 5 });
    app.transact({ label: 'Save view' }, (tx) => {
      const layout = {
        sorting: [],
        hiddenColumns: [],
        columnOrder: [],
        columnWidths: {},
        groupBy: null,
      };
      createSavedView(tx, {
        scope: 'questions',
        name: 'All',
        filter: EMPTY_QUESTION_FILTER,
        layout,
      });
      createSavedView(tx, { scope: 'concepts', name: 'All', filter: EMPTY_CONCEPT_FILTER, layout });
    });
    const backup = JSON.parse(await (await app.createBackup()).text());
    const [question] = backup.collections.questions;
    const [view] = backup.collections.savedViews;
    delete question.status;
    delete view.filter.statuses;
    const file = new Blob([JSON.stringify({ ...backup, schemaVersion: 5 })]);

    const { collections } = await app.readBackup(file);
    expect(collections.questions).toEqual([{ ...question, status: 'new' }]);
    expect(collections.savedViews).toMatchObject([
      { id: view.id, filter: EMPTY_QUESTION_FILTER },
      { filter: EMPTY_CONCEPT_FILTER },
    ]);
  });

  it('upgrades backups with the same migration', async () => {
    const tab = await openTab();
    const { migrateSnapshot } = await import('./migrations');
    const snapshot = tab.emptySnapshot({ concepts: [{ id: 'a' } as never] });
    expect(migrateSnapshot(snapshot, 1, [addAliases]).collections.concepts).toEqual([
      { id: 'a', aliases: [] },
    ]);
    expect(migrateSnapshot(snapshot, 99, [addAliases]).collections.concepts).toEqual([{ id: 'a' }]);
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

describe('replacing and cleaning up', () => {
  it('keeps replaced data aside, including unsaved changes, and can bring it back', async () => {
    const name = nextDatabase();
    const open = async () => {
      const app = await openApp(name);
      const titles = () =>
        [...app.useEntities.getState().concepts.values()].map((concept) => concept.title);
      return { ...app, titles };
    };
    const first = await open();
    expect(first.useReplacedAt.getState().at).toBeNull();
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
      ({ table: 'attachments', id, value: { id, createdAt, blob: new Blob() }, at: '' }) as never;
    await gateway.applyChanges([file('att_used'), file('att_unused')]);
    tab.saveDocument('doc_used', [image('att_used')]);
    tab.saveDocument('doc_unused', [image('att_unused')]);
    tab.addConcept('Redis', { documentId: 'doc_used' });
    await tab.persistence.flush();

    // Something written just now may belong to another tab's unsaved concept.
    expect((await tab.findUnusedContent()).documentIds).toEqual([]);
    const later = Date.now() + 2 * 60 * 60_000;
    const unused = await tab.findUnusedContent(later);
    expect(unused).toEqual({
      documentIds: ['doc_unused'],
      drawingIds: [],
      attachmentIds: ['att_unused'],
    });
    expect(await tab.deleteUnusedContent(unused, later)).toBe(true);
    expect(await gateway.getContent('documents', 'doc_unused')).toBeUndefined();
    expect(await gateway.getContent('documents', 'doc_used')).toBeDefined();
  });
});
