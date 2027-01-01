import { beforeEach, describe, expect, it } from 'vitest';
import { markdownToBlocks, updateConcepts, type DrawingContent, type Id } from '@/domain';
import { runSql } from './testing-server';
import { openApp, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

const storedText = async (app: App, id: Id) =>
  (await app.gateway.getContent('documents', id))?.plainText;
const write = async (app: App, id: Id, markdown: string) => {
  app.saveDocument(id, markdownToBlocks(markdown));
  await app.persistence.flush();
};
/** The texts of the earlier versions, latest first. */
const earlierTexts = async (app: App, id: Id) => {
  const { earlier } = await app.readVersions('documents', id);
  const versions = earlier.map(({ revision }) => app.readVersion('documents', id, revision));
  return (await Promise.all(versions)).map(({ plainText }) => plainText);
};

/** The server does not keep a version of what the same person wrote a moment ago. */
const makeOlder = (table: 'documents' | 'drawings') =>
  runSql(`UPDATE ${table} SET created_at = '2026-01-01T00:00:00.000Z'`);

/** Redis with a text, which another computer replaced later. */
async function openWithText() {
  const app = await openApp();
  const { id } = app.addConcept('Redis');
  const textId = app.createDocument(id, markdownToBlocks('First'));
  app.transact({ label: 'Write' }, (tx) => updateConcepts(tx, [id], { documentId: textId }));
  await app.persistence.flush();
  await makeOlder('documents');
  const other = await openApp({ on: 2 });
  await other.loadDocument(textId);
  await write(other, textId, 'Second');
  return { app, other, textId, conceptId: id };
}

describe('the versions of a text', () => {
  it('can be put back, and the present text becomes a version even if it was just written', async () => {
    const { other: app, textId, conceptId } = await openWithText();
    await write(app, textId, 'Second, longer');
    const { current, earlier } = await app.readVersions('documents', textId);
    expect(current).toMatchObject({ writtenBy: 'Test' });
    const undo = await app.restorePage(conceptId, earlier.at(-1)!.revision);
    expect(app.getCachedDocument(textId)?.plainText).toBe('First');
    await app.persistence.flush();
    expect(await storedText(app, textId)).toBe('First');
    expect(await earlierTexts(app, textId)).toContain('Second, longer');

    await undo?.();
    await app.persistence.flush();
    expect(await storedText(app, textId)).toBe('Second, longer');
  });

  it('are combined with what somebody else has written since', async () => {
    const { app, other, textId, conceptId } = await openWithText();
    await write(other, textId, 'Second\n\nAdded elsewhere');
    const { earlier } = await app.readVersions('documents', textId);
    app.saveDocument(textId, markdownToBlocks('Written here'));
    await app.restorePage(conceptId, earlier.at(-1)!.revision);
    await app.persistence.flush();
    // What was here a moment ago is on the server, with what came from elsewhere.
    expect((await earlierTexts(app, textId))[0]).toContain('Written here');
  });

  it('are not put back while the present text could get lost', async () => {
    const { other: app, textId, conceptId } = await openWithText();
    const { earlier } = await app.readVersions('documents', textId);
    app.control.fail = true;
    app.saveDocument(textId, markdownToBlocks('Only here'));
    await expect(app.restorePage(conceptId, earlier[0]!.revision)).rejects.toThrow('not saved yet');
    expect(app.getCachedDocument(textId)?.plainText).toBe('Only here');
  });

  it('are found for a concept that does not know its text any more', async () => {
    const { app, textId, conceptId } = await openWithText();
    app.transact({ label: 'Edit' }, (tx) => updateConcepts(tx, [conceptId], { documentId: null }));
    expect(app.textIdOf(conceptId)).toBe(textId);
    const { earlier } = await app.readVersions('documents', textId);
    await app.restorePage(conceptId, earlier[0]!.revision);
    expect(app.useEntities.getState().concepts.get(conceptId)?.documentId).toBe(textId);
  });
});

describe('the versions of a drawing', () => {
  const content = (text: string): DrawingContent => ({
    format: 'excalidraw',
    formatVersion: 1,
    scene: [text],
    files: {},
    plainText: text,
  });
  async function openWithDrawing() {
    const app = await openApp();
    const id = app.createDrawing(content('Boxes'));
    await app.persistence.flush();
    await makeOlder('drawings');
    const other = await openApp({ on: 2 });
    const release = await other.reserveDrawing(id);
    other.saveDrawing(id, content('Circles'), { basedOn: content('Boxes'), newFiles: [] });
    release?.();
    await other.persistence.flush();
    const [version] = (await other.readVersions('drawings', id)).earlier;
    return { app: other, id, revision: version!.revision };
  }
  const drawn = async (app: App, id: Id) => {
    await app.persistence.flush();
    const { content: stored, conflicts } = (await app.gateway.getContent('drawings', id))!;
    return [stored.plainText, ...conflicts.map(({ plainText }) => plainText)];
  };

  it('can be put back, and taken away again', async () => {
    const { app, id, revision } = await openWithDrawing();
    const undo = await app.restoreDrawingVersion(id, revision);
    expect(await drawn(app, id)).toEqual(['Boxes']);
    expect((await app.readVersions('drawings', id)).earlier).toHaveLength(2);
    await undo?.();
    expect(await drawn(app, id)).toEqual(['Circles']);
  });

  it('are not put back while another tab draws', async () => {
    const { app, id, revision } = await openWithDrawing();
    const tab = await openApp({ on: 2 });
    const release = await tab.reserveDrawing(id);
    await expect(app.restoreDrawingVersion(id, revision)).rejects.toThrow('open in another tab');
    release?.();
  });
});

describe('the history of the other fields', () => {
  it('has earlier values, and edits that another computer has overruled', async () => {
    const app = await openApp();
    const { id } = app.addConcept('Redis');
    await app.persistence.flush();
    const other = await openApp({ on: 2 });
    const rename = (tab: App, title: string) =>
      tab.transact({ label: 'Rename' }, (tx) => updateConcepts(tx, [id], { title }));
    app.control.isOffline = true;
    rename(app, 'Overruled');
    await new Promise((resolve) => setTimeout(resolve, 5));
    rename(other, 'Redis 8');
    await other.persistence.flush();
    app.control.isOffline = false;
    await app.checkNow();
    await app.persistence.flush();

    const { states, next } = await app.readHistory('concepts', id);
    expect(next).toBeNull();
    const [mine, theirs] = ['lost', 'update'].map((kind) =>
      states.find((earlier) => earlier.kind === kind),
    );
    const shown = app.useEntities.getState().concepts.get(id)?.title;
    expect(new Set([shown, mine?.value.title])).toEqual(new Set(['Redis 8', 'Overruled']));
    expect(theirs).toMatchObject({ actor: 'Test', value: { title: 'Redis' } });
  });
});
