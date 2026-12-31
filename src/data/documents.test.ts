import { beforeEach, describe, expect, it } from 'vitest';
import {
  addLayer,
  createDiagramBlock,
  diagramsIn,
  EMPTY_DRAWING,
  markdownToBlocks,
  type DocBlock,
} from '@/domain';
import { openApp, resetBrowser } from './testing-tabs';

/** Two editors in one tab, e.g. on the page and in the side panel, write into one document. */
beforeEach(resetBrowser);

const write = (markdown: string, prefix?: string): DocBlock[] => markdownToBlocks(markdown, prefix);

async function openDocument(markdown: string) {
  const app = await openApp();
  app.saveDocument('doc_1', write(markdown));
  const blocks = () => app.getCachedDocument('doc_1')?.blocks ?? [];
  const text = () => app.getCachedDocument('doc_1')?.plainText.split('\n');
  return { app, blocks, text };
}

describe('saving a document that was changed since the writer has read it', () => {
  it('keeps both changes and stores them', async () => {
    const { app, blocks, text } = await openDocument('One\n\nTwo');
    const start = blocks();
    app.saveDocument('doc_1', write('One from the page\n\nTwo'), start);
    app.saveDocument('doc_1', write('One\n\nTwo from the panel'), start);
    expect(text()).toEqual(['One from the page', 'Two from the panel']);

    await app.persistence.flush();
    const stored = await app.gateway.getContent('documents', 'doc_1');
    expect(stored?.plainText).toBe('One from the page\nTwo from the panel');
  });

  it('keeps text that the writer has not seen when it saves once more', async () => {
    const { app, blocks, text } = await openDocument('One\n\nTwo');
    const start = blocks();
    app.saveDocument('doc_1', write('One from the page\n\nTwo'), start);
    const first = write('One\n\nTwo from');
    app.saveDocument('doc_1', first, start);
    app.saveDocument('doc_1', write('One\n\nTwo from the panel'), first);
    expect(text()).toEqual(['One from the page', 'Two from the panel']);
  });

  it('does not write again what is there already', async () => {
    const { app, blocks } = await openDocument('One\n\nTwo');
    const start = blocks();
    app.saveDocument('doc_1', write('One\n\nTwo from the panel'), start);
    const current = app.getCachedDocument('doc_1');
    app.saveDocument('doc_1', start, start);
    expect(app.getCachedDocument('doc_1')).toBe(current);
  });

  it('replaces the content for a writer that does not tell what it has read', async () => {
    const { app, text } = await openDocument('One\n\nTwo');
    app.saveDocument('doc_1', write('Three'));
    expect(text()).toEqual(['Three']);
  });
});

it('creates one document from what two editors start for the same owner', async () => {
  const app = await openApp();
  const id = app.createDocument('cpt_1', write('From the page', 'a'), []);
  expect(app.createDocument('cpt_1', write('From the panel', 'b'), [])).toBe(id);
  const text = app.getCachedDocument(id)?.plainText.split('\n');
  expect(text?.toSorted()).toEqual(['From the page', 'From the panel']);
});

describe('a diagram in a text', () => {
  it('leaves a version behind when it is deleted, also when he types on before that is saved', async () => {
    const app = await openApp();
    app.saveDocument('doc_1', [createDiagramBlock('Plan', 'drw_1'), ...write('One')]);
    await app.persistence.flush();
    app.saveDocument('doc_1', write('One'));
    app.saveDocument('doc_1', write('One and more'));
    expect(app.persistence.get('documents', 'doc_1')).toMatchObject({ keepsVersion: true });
  });

  it('keeps a new layer in which something was drawn when the step before is undone', async () => {
    const app = await openApp();
    app.saveDocument('doc_1', [createDiagramBlock('Plan', 'drw_1')]);
    const layers = () => diagramsIn(app.getCachedDocument('doc_1')!.blocks)[0]!.layers.length;
    const { id } = app.getCachedDocument('doc_1')!.blocks[0]!;
    const add = () => {
      const drawingId = app.createDrawing(EMPTY_DRAWING);
      app.changeText(
        'Add layer',
        'doc_1',
        (blocks) => addLayer(blocks, id, { name: 'L', drawingId }).blocks,
      );
      return drawingId;
    };
    add();
    expect(app.undo()).toMatchObject({ label: 'Add layer', done: true });
    expect(layers()).toBe(1);
    expect(app.redo()).toMatchObject({ done: true });
    expect(layers()).toBe(2);

    const drawingId = add();
    await new Promise((resolve) => setTimeout(resolve, 5));
    app.saveDrawing(
      drawingId,
      { ...EMPTY_DRAWING, scene: { elements: [] }, plainText: 'Drawn' },
      { basedOn: EMPTY_DRAWING, newFiles: [] },
    );
    expect(app.undo()).toMatchObject({ done: false });
    expect(layers()).toBe(3);
  });
});
