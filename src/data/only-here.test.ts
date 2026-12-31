import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addConceptToBoard,
  createRelationship,
  markdownToBlocks,
  updateConcepts,
  type Concept,
  type DrawingContent,
  type Id,
} from '@/domain';
import type { OnlyHere } from './only-here';
import { openApp, resetBrowser, saveElsewhere, type App } from './testing-tabs';

beforeEach(resetBrowser);

const linkingTo = (...links: string[]): DrawingContent => ({
  format: 'test',
  formatVersion: 1,
  scene: { elements: links.map((link) => ({ link })) },
  files: {},
  plainText: '',
});

const makeBoard = (app: App, name: string, concepts: readonly Concept[], drawingIds: Id[] = []) =>
  app.transact({ label: 'Add board' }, (tx) => {
    const { id } = app.createNewBoard(tx, { name, drawingIds });
    for (const { id: conceptId } of concepts) {
      addConceptToBoard(tx, id, conceptId, { x: 0, y: 0 });
    }
    return id;
  });
const write = (app: App, { id }: Concept, markdown: string) => {
  const documentId = app.createDocument(id, markdownToBlocks(markdown));
  app.transact({ label: 'Write' }, (tx) => updateConcepts(tx, [id], { documentId }));
};
const connect = (app: App, a: Concept, b: Concept) =>
  app.transact({ label: 'Connect' }, (tx) =>
    createRelationship(tx, { sourceId: a.id, targetId: b.id }),
  );
/** Three concepts on a board. */
async function openWithBoard() {
  const app = await openApp();
  const [a, b, c] = ['Alpha', 'Beta', 'Gamma'].map((title) => app.addConcept(title));
  const board = makeBoard(app, 'Payments', [a!, b!, c!]);
  return { app, a: a!, b: b!, c: c!, board };
}
const titles = ({ going, staying }: OnlyHere) => ({
  going: going.map(({ title }) => title),
  staying: Object.fromEntries(staying.map(({ concept, reasons }) => [concept.title, reasons])),
});

describe('what is only on a board', () => {
  it('is known with what was written a moment ago, and with what another computer has saved', async () => {
    const { app, a, c, board } = await openWithBoard();
    write(app, a, `[Beta](/concepts/${c.id})`);
    expect(titles(await app.findOnlyHere([board]))).toEqual({
      going: ['Alpha', 'Beta', 'Gamma'],
      staying: {},
    });

    const other = await openApp({ on: 2 });
    makeBoard(other, 'Checkout', [a]);
    await other.persistence.flush();
    write(app, app.addConcept('Elsewhere'), `[Alpha](/concepts/${a.id})`);
    expect(titles(await app.findOnlyHere([board]))).toEqual({
      going: ['Beta'],
      staying: {
        Alpha: ['on board “Checkout”', 'linked in the text of “Elsewhere”'],
        Gamma: ['linked in the text of “Alpha”'],
      },
    });
  });

  it('is what the shapes of a drawing lead to, but not in a version that was not chosen', async () => {
    const { app, a, b, c } = await openWithBoard();
    const question = app.addQuestion('Design Stripe');
    const drawingId = app.createDrawing(
      linkingTo(`/concepts/${a.id}`, `/questions/${question.id}`, '/concepts/cpt_gone'),
    );
    const drawn = makeBoard(app, 'Drawn', [], [drawingId]);
    const free = app.addConcept('Only drawn');
    await app.persistence.flush();
    const drawing = (await app.gateway.getContent('drawings', drawingId))!;
    const value = {
      ...drawing,
      content: linkingTo(
        ...[a, free].map(({ id }) => `/concepts/${id}`),
        `/questions/${question.id}`,
      ),
      conflicts: [{ ...linkingTo(`/concepts/${b.id}`), at: drawing.updatedAt }],
    };
    await saveElsewhere(app, { table: 'drawings', id: drawingId, value });

    const found = await app.findOnlyHere([drawn]);
    expect(titles(found)).toEqual({
      going: ['Only drawn'],
      staying: { Alpha: ['on board “Payments”'] },
    });
    expect(found.questions.map(({ title }) => title)).toEqual(['Design Stripe']);
    // On the way back, the version that nobody has chosen counts as well.
    const payments = [...app.useEntities.getState().boards.values()].find(
      ({ name }) => name === 'Payments',
    )!;
    expect(titles(await app.findOnlyHere([payments.id]))).toEqual({
      going: [c.title],
      staying: { Alpha: ['on board “Drawn”'], Beta: ['on board “Drawn”'] },
    });
  });

  it('is asked again before it is deleted: what came to the board since is not among it', async () => {
    const { app, a, b, c, board } = await openWithBoard();
    const { going } = await app.findOnlyHere([board]);
    const other = await openApp({ on: 2 });
    const added = other.addConcept('Added since');
    other.transact({ label: 'Add' }, (tx) =>
      addConceptToBoard(tx, board, added.id, { x: 0, y: 0 }),
    );
    connect(other, added, b);
    write(other, added, `[Gamma](/concepts/${c.id})`);
    await other.persistence.flush();

    const again = await app.findOnlyHere([board], new Set(going.map(({ id }) => id)));
    expect(titles(again)).toEqual({
      going: [a.title],
      staying: {
        Beta: ['connected with “Added since”'],
        Gamma: ['linked in the text of “Added since”'],
      },
    });
  });

  it('is not known without a connection, or while something cannot be read', async () => {
    const { app, a, board } = await openWithBoard();
    await app.persistence.flush();
    app.control.isOffline = true;
    await expect(app.findOnlyHere([board])).rejects.toThrow();
    write(app, a, 'Written without a connection');
    await expect(app.findOnlyHere([board])).rejects.toThrow(/could not be saved/);
    app.control.isOffline = false;
    app.control.fail = true;
    await expect(app.findOnlyHere([board])).rejects.toThrow();
    app.control.fail = false;
    expect(titles(await app.findOnlyHere([board])).going).toHaveLength(3);
  });

  it('is not known when so much has changed elsewhere that the page is loaded again', async () => {
    const { app, a, b, board } = await openWithBoard();
    await app.persistence.flush();
    const other = await openApp({ on: 2 });
    makeBoard(other, 'Elsewhere', [a, b]);
    await other.persistence.flush();
    const reload = vi.spyOn(window.location, 'reload');
    // What the server says after more than 3,000 changes.
    vi.spyOn(app.disturbed, 'fetchChanges').mockResolvedValue(null);
    await expect(app.findOnlyHere([board])).rejects.toThrow(/loaded again/);
    expect(reload).toHaveBeenCalledOnce();
    // Also while it is still being loaded.
    await expect(app.findOnlyHere([board])).rejects.toThrow(/loaded again/);
    app.close();
    const next = await openApp();
    expect(titles(await next.findOnlyHere([board])).going).toEqual(['Gamma']);
  });

  it('is not known while a drawing cannot be read, or what leads to its concepts', async () => {
    const { app, a } = await openWithBoard();
    const drawn = makeBoard(app, 'Drawn', [], [app.createDrawing(linkingTo(`/concepts/${a.id}`))]);
    for (const reading of ['getContent', 'findLeading'] as const) {
      const spy = vi.spyOn(app.disturbed, reading).mockRejectedValue(new Error(`No ${reading}`));
      await expect(app.findOnlyHere([drawn])).rejects.toThrow(`No ${reading}`);
      spy.mockRestore();
    }
  });
});
