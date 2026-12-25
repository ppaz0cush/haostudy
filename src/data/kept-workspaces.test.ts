import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Concept } from '@/domain';
import { MIGRATIONS, type Migration } from './migrations';
import { damage, nextDatabase, openApp, openTab, resetBrowser } from './testing-tabs';

type App = Awaited<ReturnType<typeof openApp>>;

beforeEach(resetBrowser);

const titles = (app: App) =>
  [...app.useEntities.getState().concepts.values()].map((concept) => concept.title);
const kept = (app: App) => app.useKeptWorkspaces.getState().kept;
const image = (id: string) => [
  { id: 'b1', type: 'image', props: { url: `attachment:${id}` }, children: [] },
];

/** The app as it will be after an update that comes with this migration. */
const next = MIGRATIONS.at(-1)!.version + 1;
const migration = (upgrade: (concept: Concept) => unknown): Migration[] => [
  ...MIGRATIONS,
  { version: next, description: 'A change of concepts', tables: { concepts: upgrade } },
];
const faulty = migration((concept) => ({ ...concept, description: '' }));
const broken = migration(() => {
  throw new Error('cannot read this');
});
async function openWith(name: string, migrations: Migration[]) {
  const gateway = (await openTab()).createIndexedDbGateway({ name, migrations });
  const workspace = (await gateway.loadWorkspace())!;
  return { gateway, workspace, concepts: workspace.collections.concepts };
}

/** A workspace with one concept whose document shows an image. */
async function createNotes(name: string) {
  const app = await openApp(name);
  const url = app.addAttachment(new File(['png'], 'diagram.png', { type: 'image/png' }));
  const imageId = url.replace('attachment:', '');
  app.saveDocument('doc_1', image(imageId));
  const redis = app.addConcept('Redis', { description: 'Years of notes', documentId: 'doc_1' });
  await app.persistence.flush();
  return { app, redis, imageId };
}

describe('replaced data', () => {
  it('stays, including unsaved changes, however often everything is replaced', async () => {
    const name = nextDatabase();
    const first = await openApp(name);
    expect(kept(first)).toEqual([]);
    first.addConcept('Years of knowledge');
    await first.replaceWorkspace(first.emptySnapshot());

    const second = await openApp(name);
    expect(titles(second)).toEqual([]);
    second.addConcept('The wrong file');
    await second.replaceWorkspace(second.emptySnapshot());

    const third = await openApp(name);
    expect(kept(third).map(({ counts }) => counts.concepts)).toEqual([0, 0]);
    await third.bringBackWorkspace(kept(third)[1]!.id);
    const fourth = await openApp(name);
    expect(titles(fourth)).toEqual(['Years of knowledge']);
    // What is current now is not listed a second time.
    expect(kept(fourth)).toHaveLength(2);
    await fourth.bringBackWorkspace(kept(fourth)[1]!.id);
    expect(titles(await openApp(name))).toEqual(['The wrong file']);
  });

  it('is only deleted on request', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    app.addConcept('Not needed');
    await app.replaceWorkspace(app.emptySnapshot());
    const later = await openApp(name);
    const [entry] = kept(later);
    await later.deleteKeptWorkspace(entry!.id);
    expect(kept(later)).toEqual([]);
    await expect(later.gateway.bringBack(entry!.id)).rejects.toThrow('no longer stored');
    expect(kept(await openApp(name))).toEqual([]);
  });

  it('that an earlier version of the app kept is taken over with its date', async () => {
    const name = nextDatabase();
    await openApp(name);
    const at = '2026-02-03T00:00:00.000Z';
    const { Dexie } = await import('dexie');
    const db = await new Dexie(name).open();
    const snapshot = (await openTab()).emptySnapshot({
      concepts: [{ id: 'a', title: 'Set aside' } as never],
    });
    await db.table('meta').put({ key: 'previous', id: 'w0', schemaVersion: 6, snapshot });
    await db.table('meta').update('workspace', { replacedAt: at });
    db.close();

    const app = await openApp(name);
    expect(kept(app)).toMatchObject([
      { workspaceId: 'w0', reason: 'replaced', at, counts: { concepts: 1 } },
    ]);
    await app.bringBackLatest();
    expect(titles(await openApp(name))).toEqual(['Set aside']);
  });
});

describe('several kept workspaces', () => {
  /** Notes that were updated from the version before, which leaves a copy. */
  async function createUpdatedNotes(name: string) {
    const tab = await openTab();
    const before = tab.createIndexedDbGateway({ name, migrations: MIGRATIONS.slice(0, -1) });
    await before.initialize(tab.emptySnapshot({ topics: [{ id: 'top_1' } as never] }));
    return createNotes(name);
  }

  it('share images, and deleting one leaves the others complete', async () => {
    const name = nextDatabase();
    const { imageId } = await createNotes(name);
    const { gateway } = await openWith(name, faulty);
    await gateway.replaceAll((await openTab()).emptySnapshot());
    const { kept: copies } = (await gateway.loadWorkspace())!;
    const [upgraded, replaced] = ['upgraded', 'replaced'].map((wanted) =>
      copies.find(({ reason }) => reason === wanted)!,
    );
    await gateway.deleteKept(replaced!.id);
    const { snapshot } = await gateway.readKept(upgraded!.id);
    expect(snapshot.attachments.map(({ id }) => id)).toEqual([imageId]);
    // The image belongs to that copy, and disappears together with it.
    expect((await gateway.exportAll()).attachments).toEqual([]);
    await gateway.deleteKept(upgraded!.id);
    const { Dexie } = await import('dexie');
    const db = await new Dexie(name).open();
    expect(await db.table('meta').where('key').startsWith('kept').toArray()).toEqual([]);
    db.close();
  });

  it('store an image once, however many of them need it', async () => {
    const name = nextDatabase();
    const { imageId } = await createNotes(name);
    const steps = Array.from({ length: 4 }, (_, index) => ({
      version: next + index,
      description: '',
      tables: {},
    }));
    for (let count = 1; count < 4; count++) {
      await openWith(name, [...MIGRATIONS, ...steps.slice(0, count)]);
    }
    const { gateway } = await openWith(name, [...MIGRATIONS, ...steps]);
    await gateway.replaceAll((await openTab()).emptySnapshot());
    const stored = async () => {
      const { Dexie } = await import('dexie');
      const db = await new Dexie(name).open();
      const records = await db.table('meta').where('key').startsWith('kept').toArray();
      db.close();
      const files = records.flatMap(
        ({ attachments, snapshot }) => attachments ?? snapshot?.attachments ?? [],
      ) as { id: string }[];
      return files.map(({ id }) => id);
    };
    expect(await stored()).toEqual([imageId]);
    // However the user deletes them, those that are left stay complete, and nothing is stored twice.
    for (const index of [0, 2, 0, 1, 0]) {
      const { kept: copies } = (await gateway.loadWorkspace())!;
      await gateway.deleteKept(copies[index]!.id);
      const left = (await gateway.loadWorkspace())!.kept;
      expect(await stored()).toEqual(left.length > 0 ? [imageId] : []);
      for (const { id } of left) {
        const { attachments } = (await gateway.readKept(id)).snapshot;
        expect(attachments.map((file) => file.id)).toEqual([imageId]);
      }
    }
  });

  it('can be downloaded although a late change does not survive the update', async () => {
    const name = nextDatabase();
    const { app } = await createNotes(name);
    app.control.fail = true;
    app.addConcept('Not saved yet');
    await app.persistence.flush();
    await app.gateway.replaceAll(app.emptySnapshot());
    await openApp(name);
    const strict = migration((concept) => {
      if (concept.title === 'Not saved yet') throw new Error('cannot read this');
      return concept;
    });
    const { gateway, workspace } = await openWith(name, strict);
    const replaced = workspace.kept.find(({ reason }) => reason === 'replaced')!;
    const { snapshot, schemaVersion, isComplete } = await gateway.readKept(replaced.id);
    expect(snapshot.collections.concepts.map(({ title }) => title)).toEqual(['Redis']);
    expect(schemaVersion).toBe(next - 1);
    expect(isComplete).toBe(false);
  });

  it('give back images in the form that their version knows', async () => {
    const name = nextDatabase();
    await createNotes(name);
    await openWith(name, faulty);
    const renameFiles = {
      version: next + 1,
      description: '',
      tables: { attachments: (file: { name: string }) => ({ ...file, name: `new ${file.name}` }) },
    };
    const { gateway, workspace } = await openWith(name, [...faulty, renameFiles]);
    const oldest = workspace.kept.at(-1)!;
    expect(oldest.schemaVersion).toBe(next - 1);
    const files = async () => (await gateway.readKept(oldest.id)).snapshot.attachments;
    expect((await files()).map((file) => file.name)).toEqual(['diagram.png']);
    await gateway.deleteKept(workspace.kept[0]!.id);
    expect((await files()).map((file) => file.name)).toEqual(['diagram.png']);
    await gateway.bringBack(oldest.id);
    const { attachments } = await gateway.exportAll();
    expect(attachments.map((file) => file.name)).toEqual(['new diagram.png']);
  });

  it('do not keep a tab with unsaved changes from finding its data again', async () => {
    const name = nextDatabase();
    const { app: frozen } = await createUpdatedNotes(name);
    expect(kept(frozen)).toMatchObject([{ reason: 'upgraded' }]);
    const other = await openApp(name);
    await other.gateway.replaceAll(other.emptySnapshot());
    const copies = (await other.gateway.loadWorkspace())!.kept;
    await other.gateway.bringBack(copies.find(({ reason }) => reason === 'replaced')!.id);
    // Only now does the browser let the first tab go on.
    frozen.addConcept('Typed before the tab was frozen');
    expect(await frozen.persistence.flush()).toBe(true);
    expect(titles(await openApp(name))).toContain('Typed before the tab was frozen');
  });

  it('are within reach although a late change does not fit to a damaged record', async () => {
    const name = nextDatabase();
    const { app, redis } = await createNotes(name);
    app.control.fail = true;
    app.saveDocument('doc_1', []);
    app.addConcept('Not saved yet');
    await app.persistence.flush();
    const damaged = { id: 'doc_1', blocks: null, plainText: '', updatedAt: '' };
    await damage(name, 'documents', damaged);
    await app.gateway.replaceAll(app.emptySnapshot());

    // This start moves what was not saved to the data it belongs to.
    const restarted = await openApp(name);
    const [entry] = kept(restarted);
    expect((await restarted.createBackupOfKept(entry!.id)).problem).toContain('documents #1');
    await restarted.bringBackWorkspace(entry!.id);
    const last = await openApp(name);
    expect(titles(last).toSorted()).toEqual(['Not saved yet', redis.title]);
    // What could not be combined is still there, together with the original.
    expect(kept(last).map(({ id }) => id)).toContain(entry!.id);
  });

  it('can be brought back when they lack a kind of record that came later', async () => {
    const name = nextDatabase();
    const { app } = await createNotes(name);
    await app.replaceWorkspace(app.emptySnapshot());
    const { Dexie } = await import('dexie');
    const db = await new Dexie(name).open();
    await db
      .table('meta')
      .where('key')
      .startsWith('kept-content:')
      .modify((record: { snapshot: { collections: { questionReviews?: object } } }) => {
        delete record.snapshot.collections.questionReviews;
      });
    db.close();
    const later = await openApp(name);
    await later.bringBackLatest();
    expect(titles(await openApp(name))).toEqual(['Redis']);
  });
});

describe('an update that changes the data', () => {
  it('can be taken back when it did the wrong thing', async () => {
    const name = nextDatabase();
    const { redis, imageId } = await createNotes(name);
    const updated = await openWith(name, faulty);
    expect(updated.concepts).toMatchObject([{ description: '' }]);
    const [copy] = updated.workspace.kept;
    expect(copy).toMatchObject({ reason: 'upgraded', schemaVersion: next - 1 });

    // As a backup, it is exactly what the version before wrote, with its files.
    const { snapshot, schemaVersion } = await updated.gateway.readKept(copy!.id);
    expect(schemaVersion).toBe(next - 1);
    expect(snapshot.collections.concepts).toEqual([{ ...redis }]);
    expect(snapshot.attachments.map(({ id }) => id)).toEqual([imageId]);

    // A version without the mistake can bring it back. The faulty one must not destroy the original.
    await updated.gateway.bringBack(copy!.id);
    const corrected = await openWith(
      name,
      migration((concept) => ({ ...concept, aliases: [] })),
    );
    expect(corrected.concepts).toMatchObject([{ description: '' }]);
    await corrected.gateway.bringBack(copy!.id);
    const { collections } = (await corrected.gateway.loadWorkspace())!;
    expect(collections.concepts).toEqual([{ ...redis, aliases: [] }]);
  });

  it('gives the data another id, so that tabs with the faulty data cannot write into it', async () => {
    const name = nextDatabase();
    const { redis } = await createNotes(name);
    const updated = await openWith(name, faulty);
    const other = await openWith(name, faulty);
    const id = await updated.gateway.bringBack(updated.workspace.kept[0]!.id);
    expect(id).not.toBe(updated.workspace.id);
    const change = { table: 'concepts', id: redis.id, value: null, at: '9999' } as never;
    await expect(other.gateway.applyChanges([change])).rejects.toThrow('replaced');
  });

  it('changes nothing when it fails, and says why', async () => {
    const name = nextDatabase();
    const { redis } = await createNotes(name);
    const failed = await openWith(name, broken).catch((error: unknown) => error);
    expect(failed).toMatchObject({ message: 'cannot read this' });
    expect((failed as Error).constructor.name).toBe('UpgradeError');
    const app = await openApp(name);
    expect(app.useEntities.getState().concepts.get(redis.id)).toEqual(redis);
    expect(kept(app)).toEqual([]);
  });

  it('is copied once, before the first of several steps, whatever tables come later', async () => {
    const name = nextDatabase();
    await createNotes(name);
    const addTable = { version: next + 1, description: '', newTables: ['more'], tables: {} };
    const { workspace } = await openWith(name, [...faulty, addTable as never]);
    expect(workspace.kept).toMatchObject([{ schemaVersion: next - 1, counts: { concepts: 1 } }]);
  });

  it('does not need the space for a second copy of every image', async () => {
    const name = nextDatabase();
    const { imageId } = await createNotes(name);
    const { gateway } = await openWith(name, faulty);
    const { Dexie } = await import('dexie');
    const db = await new Dexie(name).open();
    const contents = await db.table('meta').where('key').startsWith('kept-content:').toArray();
    expect(contents).toMatchObject([{ snapshot: { attachments: [] } }]);
    db.close();
    // The image is found in another copy as well, after everything was replaced.
    await gateway.replaceAll((await openTab()).emptySnapshot());
    const copies = (await gateway.loadWorkspace())!.kept;
    const copy = copies.find(({ reason }) => reason === 'upgraded')!;
    const { snapshot } = await gateway.readKept(copy.id);
    expect(snapshot.attachments.map(({ id }) => id)).toEqual([imageId]);
  });

  it('leaves a copy whose images survive cleaning up', async () => {
    const name = nextDatabase();
    const createdAt = '2026-01-01T00:00:00.000Z';
    const dates = { createdAt, updatedAt: createdAt };
    const document = { id: 'doc_1', blocks: image('att_1'), plainText: '', ...dates };
    const file = { id: 'att_1', name: 'a.png', mimeType: 'image/png', size: 0, createdAt };
    const tab = await openTab();
    await tab.createIndexedDbGateway({ name, migrations: MIGRATIONS.slice(0, -1) }).replaceAll({
      ...tab.emptySnapshot({ concepts: [{ id: 'a', documentId: 'doc_1' } as never] }),
      documents: [document as never],
      attachments: [{ ...file, blob: new Blob() }],
    });
    const app = await openApp(name);
    await app.loadDocument('doc_1');
    app.saveDocument('doc_1', []);
    const later = Date.now() + 2 * 60 * 60_000;
    expect((await app.findUnusedContent(later)).attachmentIds).toEqual([]);
    await app.deleteKeptWorkspace(kept(app)[0]!.id);
    expect((await app.findUnusedContent(later)).attachmentIds).toEqual(['att_1']);
  });

  it('leaves copies that are deleted only when they are old and many', async () => {
    const name = nextDatabase();
    await createNotes(name);
    const steps = Array.from({ length: 8 }, (_, index) => ({
      version: next + index,
      description: '',
      tables: {},
    }));
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T00:00:00.000Z') });
    const update = async (count: number, days: number) => {
      vi.setSystemTime(Date.now() + days * 24 * 60 * 60_000);
      return (await openWith(name, [...MIGRATIONS, ...steps.slice(0, count)])).workspace.kept;
    };
    for (let count = 1; count <= 6; count++) await update(count, 1);
    // Six updates within a week: a mistake in the first one may not have been noticed yet.
    const recent = await update(7, 1);
    expect(recent).toHaveLength(7);
    const late = await update(8, 60);
    expect(late.map(({ schemaVersion }) => schemaVersion - next)).toEqual([6, 5, 4, 3, 2]);
    vi.useRealTimers();
  });
});

describe('data of a newer version', () => {
  it('is refused instead of being damaged', async () => {
    const name = nextDatabase();
    const { redis } = await createNotes(name);
    await openWith(
      name,
      migration((concept) => ({ ...concept, aliases: [] })),
    );
    const failed = await openApp(name).catch((error: unknown) => error);
    expect((failed as Error).constructor.name).toBe('NewerDataError');
    const again = await openWith(
      name,
      migration((concept) => ({ ...concept, aliases: [] })),
    );
    expect(again.concepts).toEqual([{ ...redis, aliases: [] }]);
  });

  it('is not confused with a database that Dexie has completed', async () => {
    const name = nextDatabase();
    const { redis } = await createNotes(name);
    await new Promise((resolve, reject) => {
      const request = indexedDB.open(name, MIGRATIONS.at(-1)!.version * 10 + 1);
      request.addEventListener('success', () => resolve(request.result.close()));
      request.addEventListener('error', reject);
    });
    const app = await openApp(name);
    expect(app.useEntities.getState().concepts.get(redis.id)).toEqual(redis);
  });
});
