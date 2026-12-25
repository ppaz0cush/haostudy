import { blockToNode } from '@blocknote/core';
import { Selection, type Transaction } from '@tiptap/pm/state';
import type { DocBlock } from '@/domain';
import { findContents, locate } from './block-place';
import { toEditor, type DocumentEditor } from './editor-schema';
import { markAsOutside } from './outside-text';
import { replaceDifference } from './replace-difference';

/**
 * Shows blocks that were changed somewhere else. The user has not written them here, so undo does
 * not take them back, and the cursor stays where it is.
 */
export function showOutsideChange(editor: DocumentEditor, blocks: readonly DocBlock[]): void {
  // A document cannot be without blocks, an empty one consists of an empty paragraph.
  const next = blocks.length > 0 ? toEditor(blocks) : [{ type: 'paragraph' } as const];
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
}

/** Text that is replaced takes the cursor with it. It then goes back to the same place in the block. */
function rememberCursor(tr: Transaction): () => void {
  const { from } = tr.selection;
  const cursor = locate(tr.doc, from, from);
  return () => {
    if (!cursor || !tr.mapping.mapResult(from).deleted) return;
    const start = findContents(tr.doc).get(cursor.blockId);
    if (start === undefined) return;
    const offset = Math.min(cursor.from, tr.doc.nodeAt(start)!.nodeSize - 1);
    tr.setSelection(Selection.near(tr.doc.resolve(start + offset)));
  };
}
