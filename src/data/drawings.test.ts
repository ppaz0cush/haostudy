import { beforeEach, describe, expect, it } from 'vitest';
import type { Attachment, DrawingContent } from '@/domain';
import { nextDatabase, openApp, openTab, resetBrowser } from './testing-tabs';

type App = Awaited<ReturnType<typeof openApp>>;

beforeEach(resetBrowser);

const content = (text: string, files: Record<string, string> = {}): DrawingContent => ({
  format: 'test',
  formatVersion: 1,
  scene: { elements: [text] },
  files,
  plainText: text,
});
const picture = (text: string) => ({ svg: `<svg>${text}</svg>`, width: 10, height: 5 });
const draw = (app: App, id: string, next: DrawingContent, newFiles: Attachment[] = []) =>
  app.saveDrawing(id, next, { basedOn: app.getCachedDrawing(id)!.content, newFiles });
const shown = (app: App, id: string) => app.getCachedDrawing(id)?.content.plainText;
const stored = (app: App, id: string) => app.gateway.getContent('drawings', id);
const messagesArrive = () => new Promise((resolve) => setTimeout(resolve, 30));
const conflictsOf = async (app: App, id: string) =>
  (await stored(app, id))?.conflicts.map(({ plainText }) => plainText);

async function open(app: App, id: string) {
  const release = await app.reserveDrawing(id);
  expect(release).not.toBeNull();
  return release!;
}

/** The database as version 1 of the app created it. */
async function createVersion1(name: string, previous?: object): Promise<void> {
  const { Dexie } = await import('dexie');
  const db = new Dexie(name);
  const collections = Object.keys((await openTab()).emptySnapshot().collections);
  db.version(1).stores({
    ...Object.fromEntries(
      [...collections, 'documents', 'attachments'].map((table) => [table, 'id']),
    ),
    meta: 'key',
  });
  await db.table('concepts').put({ id: 'a', title: 'Years of knowledge' });
  await db.table('meta').put({ key: 'workspace', id: 'w1', replacedAt: null });
  if (previous) await db.table('meta').put({ key: 'previous', ...previous });
  db.close();
}

describe('data from before drawings existed', () => {
  it('is opened with everything in it, and takes drawings from then on', async () => {
    const name = nextDatabase();
    await createVersion1(name);
    const app = await openApp(name);
    expect(app.useEntities.getState().concepts.get('a')?.title).toBe('Years of knowledge');
    const id = app.createDrawing(content('First'));
    expect(await app.persistence.flush()).toBe(true);
    expect((await stored(app, id))?.content.plainText).toBe('First');
  });

  it('can be brought back after it was replaced, with changes that were left over', async () => {
    const name = nextDatabase();
    const { drawings: _, ...snapshot } = (await openTab()).emptySnapshot({
      concepts: [{ id: 'b', title: 'Set aside' } as never],
    });
    await createVersion1(name, { id: 'w0', schemaVersion: 1, snapshot });
    const app = await openApp(name);
    const late = { id: 'c', title: 'Late' };
    await expect(
      app.gateway.amendPrevious('w0', [
        { table: 'concepts', id: 'c', value: late, at: '' },
      ] as never),
    ).resolves.toBe(true);
    await app.bringBackPreviousWorkspace();
    const next = await openApp(name);
    const titles = [...next.useEntities.getState().concepts.values()].map(({ title }) => title);
    expect(titles).toEqual(['Set aside', 'Late']);
  });

  it('is restored from old backups', async () => {
    const tab = await openTab();
    const collections = {};
    const backup = { app: 'haostudy', schemaVersion: 1, exportedAt: '', collections };
    const file = new Blob([JSON.stringify({ ...backup, documents: [], attachments: [] })]);
    expect((await tab.readBackup(file)).drawings).toEqual([]);
  });
});

describe('drawings', () => {
  it('are part of backups, together with their files and unsaved changes', async () => {
    const app = await openApp(nextDatabase());
    const image = app.createAttachment(new Blob(['png'], { type: 'image/png' }), 'a.png');
    const id = app.createDrawing(content('Empty'));
    draw(app, id, content('With image', { f1: image.id }), [image]);
    const restored = await app.readBackup(await app.createBackup());
    expect(restored.drawings).toEqual([app.getCachedDrawing(id)]);
    expect(restored.attachments.map((file) => file.id)).toEqual([image.id]);

    const name = nextDatabase();
    await (await openApp(name)).replaceWorkspace(restored);
    const next = await openApp(name);
    expect((await stored(next, id))?.content.files).toEqual({ f1: image.id });
    expect(await (await next.readAttachment(image.id)).text()).toBe('png');
  });

  it('are recovered when the app was closed before they were saved', async () => {
    const name = nextDatabase();
    const app = await openApp(name);
    const id = app.createDrawing(content('Before'));
    await app.persistence.flush();
    app.control.fail = true;
    draw(app, id, content('After'));
    await app.persistence.flush();

    const next = await openApp(name);
    (await open(next, id))();
    expect(shown(next, id)).toBe('After');
    await next.persistence.flush();
    expect((await stored(next, id))?.content.plainText).toBe('After');
    expect(await conflictsOf(next, id)).toEqual([]);
  });

  it('keep the version from a crashed tab when another one has been drawn since', async () => {
    const name = nextDatabase();
    const crashed = await openApp(name);
    const id = crashed.createDrawing(content('Before'));
    await crashed.persistence.flush();
    crashed.control.fail = true;
    draw(crashed, id, content('From the crash'));
    await crashed.persistence.flush();
    const journal = Object.entries(localStorage as unknown as Record<string, string>);
    localStorage.clear();

    const other = await openApp(name);
    const base = (await stored(other, id))!;
    const later = { ...base, content: content('Drawn since'), updatedAt: new Date().toISOString() };
    await other.gateway.applyChanges([
      { table: 'drawings', id, value: later, base, at: later.updatedAt },
    ]);
    for (const [key, value] of journal) localStorage.setItem(key, value);
    const next = await openApp(name);
    await next.persistence.flush();
    expect((await stored(next, id))?.content.plainText).toBe('Drawn since');
    expect(await conflictsOf(next, id)).toEqual(['From the crash']);
  });

  it('are open for editing in one tab at a time, and handed over with the latest changes', async () => {
    const name = nextDatabase();
    const a = await openApp(name);
    const id = a.createDrawing(content('Before'));
    await a.persistence.flush();
    const b = await openApp(name);
    (await open(b, id))();
    await messagesArrive();
    expect(shown(b, id)).toBe('Before');

    const release = await open(a, id);
    expect(await b.reserveDrawing(id)).toBeNull();
    let finish = () => {};
    a.control.gate = new Promise((resolve) => (finish = resolve));
    draw(a, id, content('After'));
    release();
    await messagesArrive();
    expect(await b.reserveDrawing(id)).toBeNull();
    finish();
    await expect.poll(async () => (await b.reserveDrawing(id)) !== null).toBe(true);
    expect(shown(b, id)).toBe('After');
  });

  it('can be reserved by several parts of one tab at once, and again right after', async () => {
    const app = await openApp(nextDatabase());
    const id = app.createDrawing(content('One'));
    const both = await Promise.all([app.reserveDrawing(id), app.reserveDrawing(id)]);
    expect(both).not.toContain(null);
    for (const release of both) release?.();
    await app.persistence.flush();
    expect(await app.reserveDrawing(id)).not.toBeNull();
  });

  it('keep every version when they are changed in two places anyway', async () => {
    const name = nextDatabase();
    const a = await openApp(name);
    const id = a.createDrawing(content('Before'));
    await a.persistence.flush();
    const base = (await stored(a, id))!;
    for (const [index, text] of ['One', 'Two', 'Three'].entries()) {
      const at = new Date(Date.now() + index * 1000).toISOString();
      const value = { ...base, content: content(text), updatedAt: at };
      await a.gateway.applyChanges([{ table: 'drawings', id, value, base, at }]);
    }
    expect((await stored(a, id))?.content.plainText).toBe('Three');
    expect(await conflictsOf(a, id)).toEqual(['One', 'Two']);

    const next = await openApp(name);
    await open(next, id);
    next.switchDrawingVersion(id);
    expect(shown(next, id)).toBe('One');
    // Saving must not change which version is the other one.
    await next.persistence.flush();
    const [other] = next.getCachedDrawing(id)!.conflicts;
    expect(other?.plainText).toBe('Three');
    next.deleteDrawingVersion(id, other!);
    await next.persistence.flush();
    expect(shown(next, id)).toBe('One');
    expect(await conflictsOf(next, id)).toEqual(['Two']);
  });

  it('put aside what arrived while an older version was being edited', async () => {
    const app = await openApp(nextDatabase());
    const id = app.createDrawing(content('Before'));
    const basedOn = app.getCachedDrawing(id)!.content;
    draw(app, id, content('Arrived'));
    app.saveDrawing(id, content('Mine'), { basedOn, newFiles: [] });
    await app.persistence.flush();
    expect(await conflictsOf(app, id)).toEqual(['Arrived']);
  });

  it('are not deleted by an outdated deletion, and survive one when they were edited', async () => {
    const app = await openApp(nextDatabase());
    const id = app.createDrawing(content('Before'));
    await app.persistence.flush();
    await app.gateway.applyChanges([{ table: 'drawings', id, value: null, at: '9999' }]);
    draw(app, id, content('After'));
    await app.persistence.flush();
    expect((await stored(app, id))?.content.plainText).toBe('After');
  });

  it('have one picture at a time, which never hides a newer drawing', async () => {
    const app = await openApp(nextDatabase());
    const id = app.createDrawing(content('One'));
    app.saveDrawingPreview(id, content('One'), picture('one'));
    const first = app.getCachedDrawing(id)!.preview!.attachmentId;
    await app.persistence.flush();
    draw(app, id, content('Two'));
    expect(app.hasCurrentPreview(app.getCachedDrawing(id)!)).toBe(false);
    app.saveDrawingPreview(id, content('One'), picture('late'));
    expect(app.getCachedDrawing(id)!.preview!.attachmentId).toBe(first);
    app.saveDrawingPreview(id, content('Two'), picture('two'));
    expect(app.hasCurrentPreview(app.getCachedDrawing(id)!)).toBe(true);
    await app.persistence.flush();
    expect((await app.gateway.exportAll()).attachments).toHaveLength(1);
    expect((await stored(app, id))?.content.plainText).toBe('Two');
  });

  it('are copied completely and independently', async () => {
    const app = await openApp(nextDatabase());
    const image = app.createAttachment(new Blob(['png']), 'a.png');
    const id = app.createDrawing(content('Empty'));
    draw(app, id, content('Original', { f1: image.id }), [image]);
    app.saveDrawingPreview(id, app.getCachedDrawing(id)!.content, picture('original'));
    const copy = await app.copyDrawing(id);
    draw(app, id, content('Changed'));
    app.saveDrawingPreview(id, content('Changed'), picture('changed'));
    await app.persistence.flush();

    const { content: copied, preview } = (await stored(app, copy))!;
    expect(copied).toEqual(content('Original', { f1: image.id }));
    expect(await (await app.readAttachment(preview!.attachmentId)).text()).toContain('original');
    await expect(app.copyDrawing('drw_unknown')).rejects.toThrow('no longer stored');
  });

  it('are cleaned up only when no document shows them, and keep the files they use', async () => {
    const app = await openApp(nextDatabase());
    const files = ['used', 'shared', 'unused'].map((name) =>
      app.createAttachment(new Blob([name]), name),
    );
    const [used, shared, unused] = files.map((file) => file.id) as [string, string, string];
    const shownId = app.createDrawing(content(''));
    draw(app, shownId, content('Shown', { a: used, b: shared }), files);
    const goneId = app.createDrawing(content('Gone', { b: shared, c: unused }));
    const block = { id: '1', type: 'drawing', props: { drawingId: shownId }, children: [] };
    app.saveDocument('doc_1', [{ id: '0', type: 'paragraph', props: {}, children: [block] }]);
    app.addConcept('Redis', { documentId: 'doc_1' });
    await app.persistence.flush();
    expect((await app.findUnusedContent()).drawingIds).toEqual([]);
    const later = Date.now() + 2 * 60 * 60_000;
    const found = await app.findUnusedContent(later);
    expect(found).toEqual({ documentIds: [], drawingIds: [goneId], attachmentIds: [unused] });
    expect(await app.deleteUnusedContent(found, later)).toBe(true);
    expect(await stored(app, goneId)).toBeUndefined();
    expect(await stored(app, shownId)).toBeDefined();
    expect(app.getCachedDrawing(goneId)).toBeUndefined();
  });
});

describe('the safety copy of unsaved changes', () => {
  it('secures text even when a drawing is too large for it', async () => {
    const { journal } = await import('./persistence/journal');
    const setItem = localStorage.setItem.bind(localStorage);
    const limited = (key: string, value: string) => {
      if (value.length > 5000) throw new Error('quota');
      setItem(key, value);
    };
    Object.defineProperty(localStorage, 'setItem', { value: limited, configurable: true });
    const change = (table: string, id: string, value: object | null, more = {}) =>
      ({ table, id, value, at: '', ...more }) as never;
    const drawing = change('drawings', 'drw_1', { scene: 'x'.repeat(9000) });
    const text = change('documents', 'doc_1', { plainText: 'Note' });
    try {
      expect(journal.write([drawing, text])).toBe(false);
      expect(journal.readAll()[0]?.changes.map(({ id }) => id)).toEqual(['doc_1']);
    } finally {
      Object.defineProperty(localStorage, 'setItem', { value: setItem, configurable: true });
    }
    // A picture can be made again, so there is no reason to warn.
    expect(journal.write([change('attachments', 'att_1', {}, { isDerived: true })])).toBe(true);
    expect(journal.write([change('attachments', 'att_2', null), text])).toBe(true);
    expect(journal.write([change('attachments', 'att_3', {})])).toBe(false);
  });
});
