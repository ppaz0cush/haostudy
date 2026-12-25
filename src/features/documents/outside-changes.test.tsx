import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vitest';
import { documentToPlainText, markdownToBlocks, type DocBlock } from '@/domain';
import { fromEditor, schema, toEditor, type DocumentEditor } from './editor-schema';
import { showOutsideChange } from './outside-changes';

const NOTE = `Intro

- Parent
  - Child
    - Grandchild

| Mode | Loss |
| --- | --- |
| RDB | minutes |

> A quote

\`\`\`sql
select 1
\`\`\`

Outro`;

const drawing: DocBlock = {
  id: 'drawing',
  type: 'drawing',
  props: { drawingId: 'drw_1' },
  children: [],
};
const note = (): DocBlock[] => [...markdownToBlocks(NOTE), drawing];

function openEditor(blocks: DocBlock[]): DocumentEditor {
  const editor = BlockNoteEditor.create({ schema, initialContent: toEditor(blocks) });
  // Undo does nothing in an editor that is not on the page.
  editor.mount(document.body.appendChild(document.createElement('div')));
  return editor;
}

const shown = (editor: DocumentEditor) => fromEditor(editor.document);
const text = (editor: DocumentEditor) => documentToPlainText(shown(editor)).split('\n');
/** Replaces words wherever they are, as another editor would have done. */
const reword = (blocks: DocBlock[], from: string, to: string): DocBlock[] =>
  JSON.parse(JSON.stringify(blocks).replace(from, to)) as DocBlock[];
const paragraph = (id: string, words: string): DocBlock => ({ ...markdownToBlocks(words)[0]!, id });

function type(editor: DocumentEditor, blockId: string, words: string): void {
  editor.setTextCursorPosition(blockId, 'end');
  editor.insertInlineContent(words);
}
const idOf = (editor: DocumentEditor, words: string): string => {
  let found = '';
  editor.forEachBlock((block) => {
    if (documentToPlainText([{ ...fromEditor([block])[0]!, children: [] }]) !== words) return true;
    found = block.id;
    return false;
  });
  return found;
};

describe('showing what was written elsewhere', () => {
  it.each([
    ['text in a nested list', (blocks: DocBlock[]) => reword(blocks, 'Grandchild', 'Great')],
    ['a cell of a table', (blocks: DocBlock[]) => reword(blocks, 'minutes', 'seconds')],
    ['another drawing', (blocks: DocBlock[]) => reword(blocks, 'drw_1', 'drw_2')],
    ['another kind of block', (blocks: DocBlock[]) => reword(blocks, '"quote"', '"paragraph"')],
    ['a new order', (blocks: DocBlock[]) => blocks.toReversed()],
    [
      'blocks added and removed',
      (blocks: DocBlock[]) => blocks.toSpliced(1, 2, paragraph('n', 'New')),
    ],
    ['repeated letters', (blocks: DocBlock[]) => reword(blocks, 'Intro', 'Introo')],
    ['a completely different text', () => [paragraph('x', 'Something else')]],
  ])('shows %s exactly', (_, change) => {
    const editor = openEditor(note());
    const next = change(note());
    showOutsideChange(editor, next);
    expect(shown(editor)).toEqual(shown(openEditor(next)));
  });

  it('shows an empty document as an empty line', () => {
    const editor = openEditor(note());
    showOutsideChange(editor, []);
    expect(text(editor).join('')).toBe('');
    expect(editor.document).toHaveLength(1);
  });

  it('is not undone, while own changes before and after it are', () => {
    const editor = openEditor(note());
    const start = shown(editor);
    type(editor, idOf(editor, 'Intro'), ' mine');
    const mine = shown(editor);
    const changed = reword(reword(mine, 'Grandchild', 'Great'), 'minutes', 'seconds');
    showOutsideChange(editor, [...changed, paragraph('n', 'New')]);
    type(editor, idOf(editor, 'Outro'), ' mine');

    editor.undo();
    editor.undo();
    editor.undo();
    const expected = reword(reword(start, 'Grandchild', 'Great'), 'minutes', 'seconds');
    expect(text(editor)).toEqual(
      documentToPlainText([...expected, paragraph('n', 'New')]).split('\n'),
    );
    editor.redo();
    expect(text(editor)[0]).toBe('Intro mine');
  });

  it('keeps own steps in a paragraph that was changed elsewhere, too', () => {
    const editor = openEditor(note());
    type(editor, idOf(editor, 'Intro'), ' mine');
    showOutsideChange(editor, reword(shown(editor), 'Intro mine', 'The intro mine'));
    editor.undo();
    expect(text(editor)[0]).toBe('The intro');
  });

  it('leaves the cursor where it is', () => {
    const editor = openEditor(note());
    type(editor, idOf(editor, 'Outro'), ' mine');
    const changed = reword(shown(editor), 'Outro mine', 'An outro mine');
    showOutsideChange(editor, [paragraph('n', 'New'), ...changed.slice(1)]);
    editor.insertInlineContent('!');
    expect(text(editor)).toContain('An outro mine!');
  });
});
