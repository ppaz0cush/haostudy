import { beforeEach, describe, expect, it } from 'vitest';
import { createBoard, deleteBoard, drawingOf, EMPTY_DRAWING, type DrawingContent } from '@/domain';
import { runSql } from './testing-server';
import { openApp, resetBrowser, type App } from './testing-tabs';

beforeEach(resetBrowser);

const DRAWN: DrawingContent = {
  ...EMPTY_DRAWING,
  scene: { elements: ['Của tôi 🎯'] },
  plainText: 'Của tôi 🎯',
};
const newBoard = (app: App, name = 'Drawn') => {
  const drawingId = app.createDrawing(EMPTY_DRAWING);
  const board = app.transact({ label: 'Create board' }, (tx) =>
    createBoard(tx, { name, drawingIds: [drawingId] }),
  );
  return { board, drawingId };
};
const draw = (app: App, id: string, content = DRAWN) =>
  app.saveDrawing(id, content, { basedOn: app.getCachedDrawing(id)!.content, newFiles: [] });
const boardIn = (app: App, id: string) => app.useEntities.getState().boards.get(id);
const stored = async (app: App, id: string) => {
  await app.persistence.flush();
  return (await app.gateway.getContent('drawings', id))?.content;
};
const remove = (app: App, id: string) =>
  app.transact({ label: 'Delete board' }, (tx) => deleteBoard(tx, id));
/** Long enough ago for what belongs to nothing to be deleted with the trash. */
const age = () => runSql("UPDATE drawings SET updated_at = '2026-01-01T00:00:00.000Z'");
const emptyTrash = async (app: App) => {
  await app.persistence.flush();
  await age();
  await app.deleteForGood((await app.readTrash()).revision);
};

describe('a board that is a drawing', () => {
  it('is on another computer with what is drawn on it, and survives emptying the trash', async () => {
    const app = await openApp();
    const { board, drawingId } = newBoard(app);
    draw(app, drawingId);
    await emptyTrash(app);
    const other = await openApp({ on: 2 });
    expect(drawingOf(boardIn(other, board.id)!)).toBe(drawingId);
    expect(await stored(other, drawingId)).toEqual(DRAWN);
    expect((await other.readOwnerless()).items).toEqual([]);
  });

  it('comes back from the trash, and by undo, with what is drawn on it', async () => {
    const app = await openApp();
    const { board, drawingId } = newBoard(app);
    draw(app, drawingId);
    remove(app, board.id);
    app.undo();
    expect(boardIn(app, board.id)).toBeDefined();
    remove(app, board.id);
    await app.persistence.flush();
    const { entries } = await app.readTrash();
    await app.restoreFromTrash(entries[0]!.step, 'Restore');
    expect(drawingOf(boardIn(app, board.id)!)).toBe(drawingId);
    expect(await stored(app, drawingId)).toEqual(DRAWN);
  });

  it('is empty when undo brings it back after it was deleted for good, but no graph', async () => {
    const app = await openApp();
    const { board, drawingId } = newBoard(app);
    draw(app, drawingId);
    remove(app, board.id);
    await emptyTrash(app);
    app.undo();
    expect(await stored(app, drawingId)).toEqual(EMPTY_DRAWING);
    expect(app.persistence.pending()).toEqual([]);
    const other = await openApp({ on: 2 });
    expect(drawingOf(boardIn(other, board.id)!)).toBe(drawingId);
  });

  it('is not taken back by undo once somebody has drawn on it', async () => {
    const app = await openApp();
    const [kept, gone] = [newBoard(app, 'Kept'), newBoard(app, 'Gone')];
    // Nobody draws within the same millisecond.
    await new Promise((resolve) => setTimeout(resolve, 5));
    draw(app, kept.drawingId);
    app.undo();
    app.undo();
    expect(boardIn(app, gone.board.id)).toBeUndefined();
    expect(boardIn(app, kept.board.id)).toBeDefined();
  });

  it('is in a backup, and stays a drawing when the backup has lost what is drawn on it', async () => {
    const app = await openApp();
    const { board, drawingId } = newBoard(app);
    draw(app, drawingId);
    const complete = await app.readBackup((await app.createBackup()).file);
    expect(complete.drawings.map(({ id, content }) => [id, content])).toEqual([[drawingId, DRAWN]]);
    const { snapshot, repairs } = app.fitSnapshot({ ...complete, drawings: [] });
    expect(snapshot.drawings).toMatchObject([{ id: drawingId, content: EMPTY_DRAWING }]);
    expect(snapshot.collections.boards.find(({ id }) => id === board.id)?.drawingIds).toEqual([
      drawingId,
    ]);
    expect(repairs).toEqual(['The board “Drawn” had lost its drawing already, and is empty now']);
  });
});
