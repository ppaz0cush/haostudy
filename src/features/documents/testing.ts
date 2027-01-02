import { BlockNoteEditor } from '@blocknote/core';
import { TextSelection } from '@tiptap/pm/state';
import { documentToPlainText, markdownToBlocks, type DocBlock } from '@/domain';
import { keepWordsAhead } from './delete-ahead';
import { fromEditor, schema, toEditor, type DocumentEditor } from './editor-schema';
import { showNotes } from './editor-notes';
import { keepOutsideText } from './outside-text';
import { showPart } from './shown-part';

export function openEditor(blocks: DocBlock[]): DocumentEditor {
  const editor = BlockNoteEditor.create({
    schema,
    extensions: [keepOutsideText, showPart, showNotes, keepWordsAhead],
    initialContent: toEditor(blocks),
  });
  // Undo does nothing in an editor that is not on the page.
  editor.mount(document.body.appendChild(document.createElement('div')));
  return editor;
}

export const paragraph = (id: string, words: string, children: DocBlock[] = []): DocBlock => ({
  ...markdownToBlocks(words)[0]!,
  id,
  children,
});

export const shown = (editor: DocumentEditor): DocBlock[] => fromEditor(editor.document);

/** One line for each block, indented like the block. */
export const outline = (blocks: readonly DocBlock[], indentation = ''): string[] =>
  blocks.flatMap((block) => [
    indentation + documentToPlainText([{ ...block, children: [] }]),
    ...outline(block.children, `${indentation}  `),
  ]);

/** Puts the cursor behind the given words, which may be in the middle of a block or in a cell. */
export function setCursor(editor: DocumentEditor, words: string): void {
  let position = 0;
  editor.prosemirrorState.doc.descendants((node, start) => {
    if (node.text?.includes(words)) position = start + node.text.indexOf(words) + words.length;
  });
  editor.transact((tr) => tr.setSelection(TextSelection.create(tr.doc, position)));
}

export function press(editor: DocumentEditor, key: string): void {
  const view = editor.prosemirrorView;
  view.someProp('handleKeyDown', (handle) =>
    handle(view, new KeyboardEvent('keydown', { key })) ? true : undefined,
  );
}
