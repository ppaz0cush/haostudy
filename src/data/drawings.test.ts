import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Attachment, DocBlock, DrawingContent } from '@/domain';
import { openApp, resetBrowser, saveElsewhere, type App } from './testing-tabs';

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

describe('drawings', () => {
  it('are part of backups, together with their files and unsaved changes', async () => {
    const app = await openApp();
    const image = app.createAttachment(new Blob(['png'], { type: 'image/png' }), 'a.png');
    const id = app.createDrawing(content('Empty'));
    draw(app, id, content('With image', { f1: image.id }), [image]);
    const restored = await app.readBackup((await app.createBackup()).file);
    expect(restored.drawings).toEqual([app.getCachedDrawing(id)]);
    expect(restored.attachments.map((file) => file.id)).toEqual([image.id]);

    await app.persistence.flush();
    await app.replaceWorkspace(app.emptySnapshot());
    await (await openApp()).replaceWorkspace(restored);
    const next = await openApp();
    expect((await stored(next, id))?.content.files).toEqual({ f1: image.id });
    expect(await (await next.readAttachment(image.id)).text()).toBe('png');
  });

  it('are recovered when the app was closed before they were saved', async () => {
    const app = await openApp();
    const id = app.createDrawing(content('Before'));
    await app.persistence.flush();
    app.control.fail = true;
    draw(app, id, content('After'));
    await app.persistence.flush();
    app.close();

    const next = await openApp();
    (await open(next, id))();
    expect(shown(next, id)).toBe('After');
    await next.persistence.flush();
    expect((await stored(next, id))?.content.plainText).toBe('After');
    expect(await conflictsOf(next, id)).toEqual([]);
  });

  it('keep the version from a crashed tab when another one has been drawn since', async () => {
    const crashed = await openApp();
    const id = crashed.createDrawing(content('Before'));
    await crashed.persistence.flush();
    crashed.control.fail = true;
    draw(crashed, id, content('From the crash'));
    await crashed.persistence.flush();
    crashed.close();
    await messagesArrive();

    const base = (await stored(crashed, id))!;
    const value = { ...base, content: content('Drawn since'), updatedAt: new Date().toISOString() };
    await saveElsewhere(crashed, { table: 'drawings', id, value });
    const next = await openApp();
    await next.persistence.flush();
    expect((await stored(next, id))?.content.plainText).toBe('Drawn since');
    expect(await conflictsOf(next, id)).toEqual(['From the crash']);
  });

  it('are open for editing in one tab at a time, and handed over with the latest changes', async () => {
    const a = await openApp();
    const id = a.createDrawing(content('Before'));
    await a.persistence.flush();
    const b = await openApp();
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

  it('can be drawn in at once, and take over what another computer has drawn a moment later', async () => {
    const here = await openApp();
    const id = here.createDrawing(content('Before'));
    await here.persistence.flush();
    const there = await openApp({ on: 2 });
    (await open(there, id))();
    draw(there, id, content('Drawn there'));
    await there.persistence.flush();

    // This tab has not heard of it, and the server takes its time.
    let answer = () => {};
    const answers = new Promise<void>((resolve) => (answer = resolve));
    here.control.travel = async (arrive, isReading) => {
      if (isReading) await answers;
      return arrive();
    };
    const release = await here.reserveDrawing(id, { isUrgent: true });
    expect(release).not.toBeNull();
    expect(shown(here, id)).toBe('Before');
    answer();
    await expect.poll(() => shown(here, id)).toBe('Drawn there');
    release!();
  });

  it('keep both versions when something was drawn before the newer one has arrived', async () => {
    const here = await openApp();
    const id = here.createDrawing(content('Before'));
    await here.persistence.flush();
    const there = await openApp({ on: 2 });
    (await open(there, id))();
    draw(there, id, content('Drawn there'));
    await there.persistence.flush();

    const release = await here.reserveDrawing(id, { isUrgent: true });
    draw(here, id, content('Drawn here'));
    await here.persistence.flush();
    release!();
    const saved = await stored(here, id);
    const versions = [saved!.content, ...saved!.conflicts].map(({ plainText }) => plainText);
    expect(new Set(versions)).toEqual(new Set(['Drawn here', 'Drawn there']));
  });

  it('can be drawn in without a connection', async () => {
    const app = await openApp();
    const id = app.createDrawing(content('Before'));
    await app.persistence.flush();
    app.control.isOffline = true;
    const release = await app.reserveDrawing(id, { isUrgent: true });
    draw(app, id, content('Drawn on the train'));
    app.control.isOffline = false;
    expect(await app.persistence.flush()).toBe(true);
    release!();
    expect((await stored(app, id))?.content.plainText).toBe('Drawn on the train');
  });

  it('can be reserved by several parts of one tab at once, and again right after', async () => {
    const app = await openApp();
    const id = app.createDrawing(content('One'));
    const both = await Promise.all([app.reserveDrawing(id), app.reserveDrawing(id)]);
    expect(both).not.toContain(null);
    for (const release of both) release?.();
    await app.persistence.flush();
    expect(await app.reserveDrawing(id)).not.toBeNull();
  });

  it('keep every version when they are changed in two places anyway', async () => {
    const a = await openApp();
    const id = a.createDrawing(content('Before'));
    await a.persistence.flush();
    // The lock only keeps tabs of one browser apart.
    const computers = [a, await openApp({ on: 2 }), await openApp({ on: 3 })];
    for (const app of computers) {
      (await open(app, id))();
      await messagesArrive();
    }
    for (const [index, text] of ['One', 'Two', 'Three'].entries()) {
      draw(computers[index]!, id, content(text));
      await messagesArrive();
    }
    const { updatedAt } = computers[2]!.getCachedDrawing(id)!;
    for (const app of computers) expect(await app.persistence.flush()).toBe(true);
    expect(await stored(a, id)).toMatchObject({ content: { plainText: 'Three' }, updatedAt });
    expect(await conflictsOf(a, id)).toEqual(['One', 'Two']);

    const next = await openApp();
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
    const app = await openApp();
    const id = app.createDrawing(content('Before'));
    const basedOn = app.getCachedDrawing(id)!.content;
    draw(app, id, content('Arrived'));
    app.saveDrawing(id, content('Mine'), { basedOn, newFiles: [] });
    await app.persistence.flush();
    expect(await conflictsOf(app, id)).toEqual(['Arrived']);
  });

  it('are opened with what another computer has saved while an older answer was on its way', async () => {
    const [a, b] = [await openApp(), await openApp({ on: 2 })];
    const id = a.createDrawing(content('One'));
    await a.persistence.flush();
    await open(b, id);
    const { getContent } = a.disturbed;
    vi.spyOn(a.disturbed, 'getContent').mockImplementationOnce(async (table, asked) => {
      const answer = await getContent(table, asked);
      draw(b, id, content('Two'));
      await b.persistence.flush();
      await a.checkNow();
      return answer;
    });
    await open(a, id);
    expect(shown(a, id)).toBe('Two');
  });

  it('are not deleted by an outdated deletion, and survive one when they were edited', async () => {
    const app = await openApp();
    const id = app.createDrawing(content('Before'));
    await app.persistence.flush();
    await saveElsewhere(app, { table: 'drawings', id, value: null });
    draw(app, id, content('After'));
    await app.persistence.flush();
    expect((await stored(app, id))?.content.plainText).toBe('After');
  });

  it('have one picture at a time, which never hides a newer drawing', async () => {
    const app = await openApp();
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
    const app = await openApp();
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

  it('are copied together with the text that shows them, or the text is not copied at all', async () => {
    const app = await openApp();
    const id = app.createDrawing(content('Original'));
    const showing = (drawingId: string): DocBlock => ({
      id: drawingId,
      type: 'drawing',
      props: { drawingId },
      content: undefined,
      children: [],
    });
    app.saveDocument('doc_source', [showing(id), showing(id)]);
    const [first, second] = await app.copyText('doc_source');
    const copy = String(first!.props['drawingId']);
    expect(copy).not.toBe(id);
    expect(second!.props['drawingId']).toBe(copy);
    expect(shown(app, copy)).toBe('Original');

    app.saveDocument('doc_source', [showing('drw_unknown')]);
    await expect(app.copyText('doc_source')).rejects.toThrow('no longer stored');
    await expect(app.copyText('doc_unknown')).rejects.toThrow('no longer stored');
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
      const { entries } = JSON.parse(journal.readRaw()[0]!.text) as { entries: { id: string }[] };
      expect(entries.map(({ id }) => id)).toEqual(['doc_1']);
    } finally {
      Object.defineProperty(localStorage, 'setItem', { value: setItem, configurable: true });
    }
    // A picture can be made again, so there is no reason to warn.
    expect(journal.write([change('attachments', 'att_1', {}, { isDerived: true })])).toBe(true);
    expect(journal.write([change('attachments', 'att_2', null), text])).toBe(true);
    // A new file goes to the browser's database, which takes a moment.
    const file = change('attachments', 'att_3', {});
    expect(journal.write([file])).toBe(false);
    await expect.poll(() => journal.write([file])).toBe(true);
  });
});
