import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  markdownToBlocks,
  recordReview,
  updateConcepts,
  updateQuestions,
} from '@/domain';
import type { DataGateway } from './gateway/types';
import { MIGRATIONS, type Migration } from './migrations';
import { damage, nextDatabase, openApp, openTab, resetBrowser } from './testing-tabs';
import { createZip, openZip } from './zip';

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

  it('starts although an unsaved change does not fit to a damaged record', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    await app.persistence.flush();
    app.control.fail = true;
    app.saveDocument('doc_1', markdownToBlocks('Note, and one more'));
    app.addConcept('Not saved yet');
    await app.persistence.flush();
    await damage(name, 'documents', { id: 'doc_1', blocks: null, plainText: '', updatedAt: '' });

    const next = await openApp(name);
    const concepts = [...next.useEntities.getState().concepts.values()];
    expect(concepts.map(({ title }) => title)).toEqual(['Not saved yet']);
    await next.persistence.flush();
    // The change that did not fit is not thrown away, and the others are not repeated.
    const journals = () => JSON.stringify(Object.entries(localStorage));
    expect(journals()).toContain('Note, and one more');
    expect(journals()).not.toContain('Not saved yet');

    // The same when the browser cannot read the document at all.
    const third = await openTab();
    const gateway = third.createIndexedDbGateway({ name });
    const getContent = () => Promise.reject(new Error('Internal error'));
    await third.startWorkspace({
      gateway: { ...gateway, getContent },
      createInitialWorkspace: async () => third.emptySnapshot(),
    });
    expect(third.useEntities.getState().concepts.size).toBe(1);
    expect(journals()).toContain('Note, and one more');

    // Closing other tabs and reloading would not help, so this is no reason to refuse cleaning up.
    vi.stubGlobal('navigator', { locks: { query: async () => ({ held: [{ name: 'one' }] }) } });
    expect(await third.canCleanUp()).toBe(true);
  });

  it('starts although a review is damaged', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    const question = app.addQuestion('Why?');
    app.transact({ label: 'Rate' }, (tx) => recordReview(tx, question.id, 3));
    await app.persistence.flush();
    // Two, because sorting only stumbles when it looks at a damaged one first.
    for (const id of ['rev_1', 'rev_2']) {
      await damage(name, 'questionReviews', { id, questionId: question.id, confidence: 2 });
    }
    app.control.fail = true;
    app.transact({ label: 'Rename' }, (tx) =>
      updateQuestions(tx, [question.id], { title: 'Why, really?' }),
    );
    await app.persistence.flush();
    const next = await openApp(name);
    expect(next.useEntities.getState().questions.get(question.id)?.title).toBe('Why, really?');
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

    const { file: backup, problem } = await tab.createBackup();
    expect(problem).toBeNull();
    const restored = await tab.readBackup(backup);
    expect(restored.collections.concepts).toEqual([concept]);
    expect(restored.documents[0]?.plainText).toBe('Note');
    const [file] = restored.attachments;
    expect(file).toMatchObject({ name: 'a.png', mimeType: 'image/png' });
    expect([...new Uint8Array(await file!.blob.arrayBuffer())]).toEqual([1, 2, 255]);
  });

  it('is reported when it could not be restored, or lacks something', async () => {
    const app = await openApp(nextDatabase());
    app.addAttachment(new File(['png'], 'fine.png', { type: 'image/png' }));
    // Pasted images usually have the same name.
    for (const id of ['att_1', 'att_2']) {
      const unreadable = new File(['png'], 'image.png', { type: 'image/png' });
      const value = {
        id,
        name: 'image.png',
        mimeType: 'image/png',
        size: 3,
        createdAt: '2026-01-01T00:00:00.000Z',
        blob: Object.assign(unreadable, {
          arrayBuffer: () => Promise.reject(new Error('The disk is broken')),
        }),
      };
      app.persistence.enqueue([{ table: 'attachments', id, value }]);
    }
    const missing = ['image.png', 'image.png'];
    const incomplete = await app.createBackup();
    expect(incomplete).toMatchObject({ problem: null, missingFiles: missing });
    // One broken image must not take everything else with it.
    const restored = await app.readBackup(incomplete.file);
    expect(restored.attachments.map(({ name }) => name)).toEqual(['fine.png']);
    expect(restored.missingFiles).toEqual(missing);

    // One that becomes unreadable while the backup is tried is named as well.
    const { arrayBuffer } = Blob.prototype;
    let reads = 0;
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
      const isLate = this.size === 3 && ++reads > 1;
      return isLate ? Promise.reject(new Error('disk')) : arrayBuffer.call(this);
    });
    expect((await app.createBackup()).missingFiles.toSorted()).toEqual(['fine.png', ...missing]);
    vi.restoreAllMocks();

    // As after going back to a version that did not know a field yet.
    const { status: _, ...question } = app.addQuestion('Asked with an older version');
    app.persistence.enqueue([{ table: 'questions', id: question.id, value: question as never }]);
    expect(await app.createBackup()).toMatchObject({
      problem: expect.stringMatching(/questions #1, status/) as string,
      missingFiles: missing,
    });
  });

  it('contains everything else when an unsaved change does not fit to a damaged record', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    app.addConcept('Redis');
    await app.persistence.flush();
    await damage(name, 'documents', { id: 'doc_1', blocks: null, plainText: '', updatedAt: '' });
    app.saveDocument('doc_1', markdownToBlocks('Note, and one more'));
    const { file, problem } = await app.createBackup();
    expect(problem).toContain('1 unsaved change');
    const data = await (await openZip(file)).get('data.json')!();
    expect(await data.text()).toContain('Redis');
  });

  it('of earlier data is tried as well, and says what it lacks', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    app.addAttachment(new File(['x'], 'broken.png', { type: 'image/png' }));
    await app.persistence.flush();
    await app.replaceWorkspace(app.emptySnapshot());
    const later = await openApp(name);
    const { id } = later.useKeptWorkspaces.getState().kept[0]!;
    expect(await later.createBackupOfKept(id)).toMatchObject({ problem: null, missingFiles: [] });
    const { arrayBuffer } = Blob.prototype;
    vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementation(function (this: Blob) {
      return this.size === 1 ? Promise.reject(new Error('disk')) : arrayBuffer.call(this);
    });
    expect(await later.createBackupOfKept(id)).toMatchObject({ missingFiles: ['broken.png'] });
  });

  it('can be restored after it was unpacked and packed again', async () => {
    const app = await openApp(nextDatabase());
    const concept = app.addConcept('Redis');
    app.addAttachment(new File(['png'], 'diagram.png', { type: 'image/png' }));
    const files = await openZip((await app.createBackup()).file);
    const unpacked = await Promise.all(
      [...files].map(async ([path, read]) => ({ path, content: await read() })),
    );
    // Most programs put the folder itself into the archive, and macOS adds files of its own.
    const repacked = await createZip([
      { path: '__MACOSX/backup/._data.json', content: new Blob(['']) },
      ...unpacked.map(({ path, content }) => ({ path: `my backup/${path}`, content })),
    ]);
    const restored = await app.readBackup(repacked.file);
    expect(restored.collections.concepts).toEqual([concept]);
    expect(await restored.attachments[0]?.blob.text()).toBe('png');
    expect(restored.missingFiles).toEqual([]);

    // The records alone are worth restoring, too, if the user knows that the images are missing.
    // Windows PowerShell separates folders with backslashes.
    const { file } = await createZip(
      unpacked.map(({ path, content }) => ({
        path: `my backup\\${path.replace('/', '\\')}`,
        content,
      })),
    );
    expect((await app.readBackup(file)).attachments).toHaveLength(1);

    const alone = await app.readBackup(await files.get('data.json')!());
    expect(alone.collections.concepts).toEqual([concept]);
    expect(alone.missingFiles).toEqual(['diagram.png']);
  });

  it('explains why a file cannot be restored', async () => {
    const tab = await openTab();
    await expect(tab.readBackup(new Blob(['{}']))).rejects.toThrow('not a HaoStudy backup');
    const complete = await (await openApp(nextDatabase())).createBackup();
    const cutOff = complete.file.slice(0, complete.file.size - 40);
    await expect(tab.readBackup(cutOff)).rejects.toThrow('not downloaded completely');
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

describe('cleaning up', () => {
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

  it('leaves alone what a change needs that could not be recovered yet', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    const [image, unused] = ['a.png', 'b.png'].map((file) =>
      app.addAttachment(new File(['png'], file, { type: 'image/png' })).replace('attachment:', ''),
    );
    app.saveDocument('doc_1', markdownToBlocks('Note'));
    app.addConcept('Redis', { documentId: 'doc_1' });
    await app.persistence.flush();
    app.control.fail = true;
    app.saveDocument('doc_1', [
      { id: 'b1', type: 'image', props: { url: `attachment:${image}` }, children: [] },
    ]);
    await app.persistence.flush();
    await damage(name, 'documents', { id: 'doc_1', blocks: null, plainText: '', updatedAt: '' });

    const next = await openApp(name);
    const later = Date.now() + 2 * 60 * 60_000;
    // The damaged document is in use, and must not prevent cleaning up the rest either.
    expect(await next.findUnusedContent(later)).toEqual({
      documentIds: [],
      drawingIds: [],
      attachmentIds: [unused],
    });
  });

  it('works when the clock of the computer was set back since', async () => {
    const app = await openApp(nextDatabase());
    app.saveDocument('doc_unused', markdownToBlocks('Not needed'));
    await app.persistence.flush();
    const later = Date.now() + 2 * 60 * 60_000;
    const unused = await app.findUnusedContent(later);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() - 60_000 });
    expect(await app.deleteUnusedContent(unused, later)).toBe(true);
    vi.useRealTimers();
    expect(await app.gateway.getContent('documents', 'doc_unused')).toBeUndefined();
  });
});
