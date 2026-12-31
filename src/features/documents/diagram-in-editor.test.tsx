import { closeHistory } from '@tiptap/pm/history';
import { describe, expect, it } from 'vitest';
import { diagramsIn, isSameContent, writeBoxNote, type DocBlock } from '@/domain';
import type { DocumentEditor } from './editor-schema';
import { showOutsideChange } from './outside-changes';
import { openEditor, paragraph, press, setCursor, shown } from './testing';

const layer = (id: string): DocBlock => ({
  id,
  type: 'drawing',
  props: { drawingId: `drw_${id}`, caption: `Layer ${id}` },
  children: [],
});
const DIAGRAM: DocBlock = {
  id: 'dgm',
  type: 'diagram',
  props: { name: 'Kiến trúc "1" <2>' },
  children: [
    layer('l1'),
    layer('l2'),
    {
      id: 'note',
      type: 'boxNote',
      props: { key: 'k1' },
      content: [{ type: 'text', text: 'Máy chủ 🖥️', styles: {} }],
      children: [paragraph('text', 'What it does')],
    },
  ],
};
const TEXT = [
  paragraph('a', 'above'),
  paragraph('list', 'outer', [DIAGRAM]),
  paragraph('b', 'below', [paragraph('c', 'nested')]),
  paragraph('z', 'last'),
];

const insideOf = (editor: DocumentEditor) => diagramsIn(shown(editor));
const step = (editor: DocumentEditor, run: () => void) => {
  editor.transact((tr) => closeHistory(tr));
  run();
};
/** What somebody writes in the note beside the diagram. */
const writeNote = (editor: DocumentEditor, words: string) =>
  showOutsideChange(editor, writeBoxNote(shown(editor), 'note', [paragraph('text', words)]));

describe('a diagram in the editor', () => {
  it('is the same as stored when nothing was done', () => {
    const editor = openEditor(TEXT);
    expect(isSameContent(shown(editor), TEXT)).toBe(true);
    editor.unmount();
  });

  it('never gets other text into it, and never loses a part', () => {
    const steps: ((editor: DocumentEditor) => void)[] = [
      (editor) => press(editor, 'Backspace'),
      (editor) => press(editor, 'Delete'),
      (editor) => press(editor, 'Enter'),
      (editor) => editor.nestBlock(),
      (editor) => editor.unnestBlock(),
      (editor) => editor.moveBlocksUp(),
      (editor) => editor.moveBlocksDown(),
      (editor) => void editor.undo(),
      (editor) => void editor.redo(),
    ];
    for (let round = 0; round < 60; round++) {
      const editor = openEditor(TEXT);
      for (let count = 0; count < 12; count++) {
        const ids: string[] = [];
        editor.forEachBlock(({ id }) => Boolean(ids.push(id)));
        const number = round * 31 + count * 17;
        const id = ids[number % ids.length]!;
        if (id !== 'dgm') editor.setTextCursorPosition(id, number % 2 ? 'start' : 'end');
        step(editor, () => steps[(number * 7 + count) % steps.length]!(editor));
        for (const { id: _, ...inside } of insideOf(editor)) {
          const { id: __, ...original } = diagramsIn(TEXT)[0]!;
          expect(inside, `Round ${round}`).toEqual(original);
        }
      }
      editor.unmount();
    }
  });

  it('keeps what was written in a note when an earlier step is undone and done again', () => {
    const editor = openEditor([paragraph('a', 'above'), DIAGRAM, paragraph('b', 'below')]);
    setCursor(editor, 'below');
    step(editor, () => editor.moveBlocksUp());
    step(editor, () => editor.insertInlineContent(' more'));
    writeNote(editor, 'Written beside it');
    const words = () => insideOf(editor).map(({ notes }) => notes[0]?.blocks);
    const written = words();
    for (const back of [editor.undo, editor.undo, editor.redo, editor.redo, editor.undo]) {
      back.call(editor);
      expect(words()).toEqual(written);
    }
    editor.unmount();
  });

  it('keeps it also when the diagram itself was moved', () => {
    const editor = openEditor([paragraph('a', 'above'), DIAGRAM, paragraph('b', 'below')]);
    step(editor, () => {
      const { block } = { block: editor.getBlock('dgm')! };
      editor.transact(() => {
        editor.removeBlocks([block]);
        editor.insertBlocks([block], 'b', 'after');
      });
    });
    writeNote(editor, 'Written beside it');
    const written = insideOf(editor);
    editor.undo();
    expect(insideOf(editor)).toEqual(written);
    expect(shown(editor).map(({ id }) => id)[1]).toBe('dgm');
    editor.unmount();
  });

  it('comes back with everything after it was deleted', () => {
    const editor = openEditor(TEXT);
    step(editor, () => void editor.removeBlocks(['dgm']));
    expect(insideOf(editor)).toEqual([]);
    editor.undo();
    expect(insideOf(editor)).toEqual(diagramsIn(TEXT));
    editor.unmount();
  });
});
