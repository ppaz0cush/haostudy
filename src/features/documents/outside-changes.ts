import { blockToNode } from '@blocknote/core';
import { Selection, type Transaction } from '@tiptap/pm/state';
import { documentToPlainText, type DocBlock } from '@/domain';
import { findContents, locate } from './block-place';
import { fromEditor, toEditor, type DocumentEditor } from './editor-schema';
import { markAsOutside } from './outside-text';
import { replaceDifference } from './replace-difference';
import { hasBlock } from './show-passage';

/**
 * Shows blocks that were changed somewhere else. The user has not written them here, so undo does
 * not take them back, and the cursor stays where it is.
 */
export function showOutsideChange(
  editor: DocumentEditor,
  blocks: readonly DocBlock[],
  waitingLine?: DocBlock,
): void {
  const shown = waitingLine ? [...blocks, waitingLine] : blocks;
  // A document cannot be without blocks, an empty one consists of an empty paragraph.
  const next = shown.length > 0 ? toEditor(shown) : [{ type: 'paragraph' } as const];
  editor.transact((tr) => {
    markAsOutside(tr);
    const restoreCursor = rememberCursor(tr);
    const group = tr.doc.firstChild!;
    const target = group.type.create(
      group.attrs,
      next.map((block) => blockToNode(block, editor.pmSchema)),
    );
    replaceDifference(tr, 0, group, target);
    if (!tr.doc.firstChild!.eq(target)) {
      tr.replaceWith(1, tr.doc.content.size - 1, target.content);
    }
    restoreCursor();
  });
  // Chrome moves the line down, but would still type where it was: into the text that has arrived.
  const caret = getSelection();
  if (waitingLine) caret?.collapse(caret.anchorNode, caret.anchorOffset);
}

/**
 * The cursor may wait in the first line of a document that was empty. Nothing has been written into
 * that line, so it is not stored, but what is typed next must not end up in the text of others.
 */
export function findWaitingLine(
  editor: DocumentEditor,
  stored: readonly DocBlock[],
): DocBlock | undefined {
  if (!editor.isFocused()) return undefined;
  const line = fromEditor([editor.getTextCursorPosition().block])[0]!;
  const isEmpty = line.type === 'paragraph' && documentToPlainText([line]) === '';
  return isEmpty && !hasBlock(stored, line.id) ? line : undefined;
}

/**
 * Text that is replaced takes the cursor with it. It then goes back to the same place in the block, or
 * to other text when the block is gone: typing or pasting would replace a picture that is selected.
 */
function rememberCursor(tr: Transaction): () => void {
  const { from } = tr.selection;
  const cursor = locate(tr.doc, from, from);
  return () => {
    if (!cursor || !tr.mapping.mapResult(from).deleted) return;
    const start = findContents(tr.doc).get(cursor.blockId);
    if (start === undefined) {
      const { $from } = tr.selection;
      const text = Selection.findFrom($from, 1, true) ?? Selection.findFrom($from, -1, true);
      if (text) tr.setSelection(text);
      return;
    }
    const offset = Math.min(cursor.from, tr.doc.nodeAt(start)!.nodeSize - 1);
    tr.setSelection(Selection.near(tr.doc.resolve(start + offset)));
  };
}
