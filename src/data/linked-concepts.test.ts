import { beforeEach, expect, it, vi } from 'vitest';
import type { Board, DrawingContent, Id } from '@/domain';
import { openApp, resetBrowser, saveElsewhere, type App } from './testing-tabs';

beforeEach(resetBrowser);

const linkingTo = (...links: string[]): DrawingContent => ({
  format: 'test',
  formatVersion: 1,
  scene: { elements: links.map((link) => ({ link })) },
  files: {},
  plainText: '',
});

/** A board that is a drawing. Says the id of the drawing. */
function drawBoard(app: App, priority: Board['priority'], content: DrawingContent): Id {
  const id = app.createDrawing(content);
  app.transact({ label: 'Add board' }, (tx) =>
    app.createNewBoard(tx, { name: 'Drawn', priority, drawingIds: [id] }),
  );
  return id;
}

it('finds every concept that a High drawing leads to, whatever form its address has', async () => {
  const app = await openApp();
  const id = drawBoard(
    app,
    'high',
    linkingTo(
      '/concepts/cpt_path#block',
      'https://study.example/draft/concepts/cpt_address',
      // Copied from the browser while the side panel was open.
      'https://study.example/draft/boards/brd_1?peek=concept:cpt_in-panel',
      'https://elsewhere.example/',
    ),
  );
  drawBoard(app, 'medium', linkingTo('/concepts/cpt_medium'));
  expect([...(await app.readLinkedConcepts())]).toEqual([
    [id, ['cpt_path', 'cpt_address', 'cpt_in-panel']],
  ]);
});

it('asks for what another computer has drawn, also in a version that nobody has chosen yet', async () => {
  const app = await openApp();
  const id = drawBoard(app, 'high', linkingTo('/concepts/cpt_1'));
  await app.persistence.flush();
  const drawing = (await app.gateway.getContent('drawings', id))!;
  const value = {
    ...drawing,
    content: linkingTo('/concepts/cpt_2'),
    conflicts: [{ ...drawing.content, at: drawing.updatedAt }],
  };
  await saveElsewhere(app, { table: 'drawings', id, value });
  expect((await app.readLinkedConcepts()).get(id)).toEqual(['cpt_2', 'cpt_1']);
});

it('fails when nobody can tell what else there is', async () => {
  const app = await openApp();
  drawBoard(app, 'high', linkingTo('/concepts/cpt_1'));
  await app.persistence.flush();
  app.control.isOffline = true;
  await expect(app.readLinkedConcepts()).rejects.toThrow();
});

it('fails when so much has changed elsewhere that the page is loaded again', async () => {
  const app = await openApp();
  drawBoard(app, 'high', linkingTo('/concepts/cpt_1'));
  await app.persistence.flush();
  const reload = vi.spyOn(window.location, 'reload');
  vi.spyOn(app.disturbed, 'fetchChanges').mockResolvedValue(null);
  await expect(app.readLinkedConcepts()).rejects.toThrow(/loaded again/);
  expect(reload).toHaveBeenCalledOnce();
});
