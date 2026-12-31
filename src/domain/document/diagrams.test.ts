import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import { takeBackText } from '../undoing/text';
import { copyBlocks, headingsOf } from './copy-blocks';
import {
  addBoxNotes,
  addLayer,
  createDiagramBlock,
  diagramsIn,
  losesDiagrams,
  moveLayer,
  noteLink,
  noteOfLink,
  placeInDiagram,
  readDiagram,
  removeBlock,
  removeLayer,
  renameBoxNote,
  renameDiagram,
  resizeLayer,
  renameLayer,
  withSceneLinks,
  writeBoxNote,
} from './diagrams';
import { drawingBlock, referencedDrawingIds } from './drawings';
import { markdownToBlocks } from './markdown-parser';
import { mergeBlocks } from './merge-blocks';
import { documentToPlainText } from './plain-text';

const paragraph = (id: string, text: string): DocBlock => ({ ...markdownToBlocks(text)[0]!, id });
const layer = (id: string, name: string): DocBlock => ({ ...drawingBlock(`drw_${id}`, name), id });
const note = (id: string, title: string, text: string): DocBlock => ({
  id,
  type: 'boxNote',
  props: { key: `k_${id}` },
  content: [{ type: 'text', text: title, styles: {} }],
  children: [paragraph(`${id}_text`, text)],
});
const DIAGRAM: DocBlock = {
  id: 'dgm',
  type: 'diagram',
  props: { name: 'Kiến trúc 🏛️' },
  children: [
    layer('l1', 'Overview'),
    layer('l2', 'Details'),
    note('n1', 'Server', 'one'),
    note('n2', 'Queue', 'two'),
  ],
};
const TEXT = [paragraph('a', 'Above'), DIAGRAM, paragraph('z', 'Below')];

/** All that somebody can read, and which drawings are shown. */
const summary = (blocks: readonly DocBlock[]) =>
  diagramsIn(blocks).map(({ name, layers, notes }) => ({
    name,
    layers: layers.map((one) => `${one.name}:${one.drawingId}`),
    notes: notes.map((one) => `${one.key}:${one.title}:${documentToPlainText(one.blocks)}`),
  }));
const write = (blocks: readonly DocBlock[], id: string, text: string) =>
  writeBoxNote(blocks, id, [paragraph(`${id}_text`, text)]) as DocBlock[];
const LAYERS = ['Overview:drw_l1', 'Details:drw_l2'];

describe('a diagram in a text', () => {
  it('has layers and notes, and changes only what is asked for', () => {
    expect(summary(TEXT)).toEqual([
      { name: 'Kiến trúc 🏛️', layers: LAYERS, notes: ['k_n1:Server:one', 'k_n2:Queue:two'] },
    ]);
    let text: readonly DocBlock[] = renameDiagram(TEXT, 'dgm', 'Plan');
    text = addLayer(text, 'dgm', { name: 'Between', drawingId: 'drw_new', behindId: 'l1' }).blocks;
    text = renameLayer(text, 'l2', 'Deep');
    text = renameBoxNote(text, 'n1', 'Máy chủ');
    text = addBoxNotes(text, 'dgm', [{ key: 'k3', title: '', blocks: [paragraph('p', 'three')] }]);
    expect(summary(text)).toEqual([
      {
        name: 'Plan',
        layers: ['Overview:drw_l1', 'Between:drw_new', 'Deep:drw_l2'],
        notes: ['k_n1:Máy chủ:one', 'k_n2:Queue:two', 'k3::three'],
      },
    ]);
    expect(text[0]).toBe(TEXT[0]);
    expect(renameDiagram(TEXT, 'dgm', 'Kiến trúc 🏛️')).toBe(TEXT);
    expect(renameDiagram(TEXT, 'gone', 'X')).toBe(TEXT);
  });

  it('always keeps a layer, and moves them past each other only', () => {
    const layersOf = (blocks: readonly DocBlock[]) => summary(blocks)[0]!.layers;
    expect(layersOf(moveLayer(TEXT, 'dgm', 'l1', 1))).toEqual(LAYERS.toReversed());
    expect(moveLayer(TEXT, 'dgm', 'l2', 1)).toBe(TEXT);
    const one = removeLayer(TEXT, 'dgm', 'l1');
    expect(layersOf(one)).toEqual(['Details:drw_l2']);
    expect(removeLayer(one, 'dgm', 'l2')).toBe(one);
  });

  it('is found from every block in it', () => {
    expect(placeInDiagram(TEXT, 'n2_text')).toMatchObject({
      diagram: { id: 'dgm' },
      note: { key: 'k_n2' },
    });
    expect(placeInDiagram(TEXT, 'l2')).toMatchObject({ layer: { drawingId: 'drw_l2' } });
    expect(placeInDiagram(TEXT, 'dgm')).toEqual({ diagram: readDiagram(DIAGRAM) });
    expect(placeInDiagram(TEXT, 'a')).toBeNull();
  });

  it('is copied with its keys, so the links of its boxes still fit', () => {
    const [copy] = copyBlocks([DIAGRAM], new Map([['drw_l1', 'drw_copy']]));
    expect(summary([copy!])[0]).toMatchObject({
      layers: ['Overview:drw_copy', 'Details:drw_l2'],
      notes: ['k_n1:Server:one', 'k_n2:Queue:two'],
    });
    expect(copy!.children[2]!.id).not.toBe('n1');
    expect(noteOfLink(noteLink('k_n1'))).toBe('k_n1');
    expect(noteOfLink('/concepts/cpt_1')).toBeNull();
    const scene = { elements: [{ link: '/notes/k_n1', text: '/notes/k_n1' }, { link: null }] };
    expect(withSceneLinks(scene, () => null)).toEqual({
      elements: [{ link: null, text: '/notes/k_n1' }, { link: null }],
    });
  });

  it('is not part of the headings of a text', () => {
    const inside = writeBoxNote(TEXT, 'n1', markdownToBlocks('## In a note'));
    expect(headingsOf([...inside, ...markdownToBlocks('## Mine')])).toHaveLength(2);
  });

  it('is missed when it is gone, or a note of it', () => {
    expect(losesDiagrams(TEXT, removeBlock(TEXT, 'dgm'))).toBe(true);
    expect(losesDiagrams(TEXT, removeBlock(TEXT, 'n1'))).toBe(true);
    expect(losesDiagrams(TEXT, removeLayer(TEXT, 'dgm', 'l2'))).toBe(true);
    expect(losesDiagrams(TEXT, removeBlock(TEXT, 'a'))).toBe(false);
    expect(losesDiagrams([], TEXT)).toBe(false);
  });

  it('begins with one layer', () => {
    expect(summary([createDiagramBlock('Plan', 'drw_1')])).toEqual([
      { name: 'Plan', layers: ['Overview:drw_1'], notes: [] },
    ]);
  });
});

describe('the width of a layer', () => {
  const widths = (blocks: readonly DocBlock[]) =>
    diagramsIn(blocks)[0]!.layers.map(({ width }) => width);

  it('belongs to that layer, and can be taken back', () => {
    const wide = resizeLayer(TEXT, 'l2', 480);
    expect(widths(wide)).toEqual([undefined, 480]);
    expect(resizeLayer(wide, 'l2', 480)).toBe(wide);
    expect(resizeLayer(wide, 'l2', undefined)).toEqual(TEXT);
  });

  it('is the same for a copy', () => {
    const copy = { name: 'Copy', drawingId: 'drw_copy', width: 480, behindId: 'l1' };
    expect(widths(addLayer(TEXT, 'dgm', copy).blocks)).toEqual([undefined, 480, undefined]);
  });
});

describe('two versions of a diagram', () => {
  it('are one diagram with what both have changed in different notes and layers', () => {
    const mine = renameLayer(write(TEXT, 'n1', 'one, mine'), 'l1', 'Mine');
    const theirs = renameDiagram(write(TEXT, 'n2', 'two, theirs'), 'dgm', 'Theirs');
    for (const merged of [mergeBlocks(TEXT, mine, theirs), mergeBlocks(TEXT, theirs, mine)]) {
      expect(summary(merged)).toEqual([
        {
          name: 'Theirs',
          layers: ['Mine:drw_l1', 'Details:drw_l2'],
          notes: ['k_n1:Server:one, mine', 'k_n2:Queue:two, theirs'],
        },
      ]);
    }
  });

  it('keep the words of both in the same note, which stays one', () => {
    const merged = mergeBlocks(TEXT, write(TEXT, 'n1', 'mine'), write(TEXT, 'n1', 'theirs'));
    expect(summary(merged)[0]!.notes).toEqual(['k_n1:Server:mine\ntheirs', 'k_n2:Queue:two']);
  });

  it('say both names, and never show a drawing twice', () => {
    const mine = renameLayer(renameBoxNote(TEXT, 'n1', 'Mine'), 'l1', 'A');
    const theirs = renameLayer(renameBoxNote(TEXT, 'n1', 'Theirs'), 'l1', 'B');
    const merged = mergeBlocks(TEXT, mine, theirs);
    expect(summary(merged)[0]).toMatchObject({
      layers: ['A / B:drw_l1', 'Details:drw_l2'],
      notes: ['k_n1:Mine / Theirs:one', 'k_n2:Queue:two'],
    });
    const drawings = referencedDrawingIds(merged);
    expect(new Set(drawings).size).toBe(drawings.length);
  });

  it('keep a name as it is when the other one has only changed the width of the picture', () => {
    const wide = resizeLayer(TEXT, 'l1', 480);
    const renamed = renameLayer(TEXT, 'l1', 'Cache');
    for (const merged of [mergeBlocks(TEXT, wide, renamed), mergeBlocks(TEXT, renamed, wide)]) {
      expect(diagramsIn(merged)[0]!.layers[0]).toMatchObject({ name: 'Cache', width: 480 });
    }
  });

  it('are combined within other blocks, too', () => {
    const fold = (blocks: readonly DocBlock[], title: string): DocBlock[] => [
      { ...paragraph('fold', title), type: 'toggleListItem', children: [...blocks] },
    ];
    const merged = mergeBlocks(
      fold(TEXT, 'Fold'),
      fold(write(TEXT, 'n1', 'mine'), 'Fold'),
      fold(write(TEXT, 'n2', 'theirs'), 'Renamed'),
    );
    expect(merged).toHaveLength(1);
    expect(documentToPlainText(merged)).toContain('Renamed');
    expect(summary(merged)[0]!.notes).toEqual(['k_n1:Server:mine', 'k_n2:Queue:theirs']);
  });

  it('lose no words when both have moved the diagram, or its list item, to the same place', () => {
    const item = (blocks: readonly DocBlock[], title: string): DocBlock => ({
      ...paragraph('item', title),
      type: 'bulletListItem',
      children: [...blocks],
    });
    const into = (inner: DocBlock): DocBlock[] => [
      { ...paragraph('fold', 'Fold'), type: 'toggleListItem', children: [inner] },
    ];
    const base = [...into(paragraph('x', 'x')), item(TEXT, 'Item')];
    const mine = into(item(renameBoxNote(TEXT, 'n1', 'My title'), 'My words'));
    const theirs = into(item(renameDiagram(TEXT, 'dgm', 'Their name'), 'Their words'));
    const merged = documentToPlainText(mergeBlocks(base, mine, theirs));
    for (const words of ['My title', 'My words', 'Their name', 'Their words']) {
      expect(merged).toContain(words);
    }
  });

  it('lose no words of a paragraph in a note that has a diagram itself', () => {
    const outer = (words: string): DocBlock[] => [
      {
        ...DIAGRAM,
        id: 'outer',
        children: [
          layer('o1', 'Outer'),
          {
            ...note('on', 'Note', ''),
            children: [{ ...paragraph('p', words), children: [DIAGRAM] }],
          },
        ],
      },
    ];
    const merged = mergeBlocks(outer('before'), outer('mine'), outer('theirs'));
    expect(documentToPlainText(merged)).toContain('mine');
    expect(documentToPlainText(merged)).toContain('theirs');
  });

  it('keep a layer that one has added and a note that the other has removed', () => {
    const mine = addLayer(TEXT, 'dgm', { name: 'New', drawingId: 'drw_3' }).blocks;
    const merged = mergeBlocks(TEXT, mine, removeBlock(TEXT, 'n2'));
    expect(summary(merged)[0]).toMatchObject({
      layers: [...LAYERS, 'New:drw_3'],
      notes: ['k_n1:Server:one'],
    });
  });
});

describe('taking back what an AI has written in notes', () => {
  it('works although he has written in another note and renamed a layer', () => {
    const written = write(TEXT, 'n1', 'by the AI');
    const now = renameLayer(write(written, 'n2', 'two, by him'), 'l1', 'His');
    const { blocks, stayed } = takeBackText(TEXT, written, now);
    expect(summary(blocks)).toEqual([
      {
        name: 'Kiến trúc 🏛️',
        layers: ['His:drw_l1', 'Details:drw_l2'],
        notes: ['k_n1:Server:one', 'k_n2:Queue:two, by him'],
      },
    ]);
    expect(stayed).toEqual([]);
  });

  it('brings back a note into its diagram', () => {
    const removed = removeBlock(TEXT, 'n1');
    const { blocks } = takeBackText(TEXT, removed, write(removed, 'n2', 'his'));
    expect(blocks).toHaveLength(3);
    expect(summary(blocks)[0]!.notes.toSorted()).toEqual(['k_n1:Server:one', 'k_n2:Queue:his']);
  });

  it('leaves what he has written in the same note, and says so', () => {
    const written = write(TEXT, 'n1', 'by the AI');
    const { blocks, stayed } = takeBackText(
      TEXT,
      written,
      write(written, 'n1', 'by the AI and him'),
    );
    expect(summary(blocks)[0]!.notes[0]).toContain('him');
    expect(stayed.length).toBeGreaterThan(0);
    expect(diagramsIn(blocks)).toHaveLength(1);
  });

  it('gives back the title of a note', () => {
    const written = renameBoxNote(TEXT, 'n1', 'AI');
    const { blocks } = takeBackText(TEXT, written, write(written, 'n2', 'his'));
    expect(summary(blocks)[0]!.notes).toEqual(['k_n1:Server:one', 'k_n2:Queue:his']);
  });
});
