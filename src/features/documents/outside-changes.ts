import { blockToNode } from '@blocknote/core';
import { Selection, type Transaction } from '@tiptap/pm/state';
import type { DocBlock } from '@/domain';
import { toEditor, type DocumentEditor } from './editor-schema';
import { replaceDifference } from './replace-difference';

/**
 * Shows blocks that were changed somewhere else. The user has not written them here, so undo does
 * not take them back, and the cursor stays where it is.
 */
export function showOutsideChange(editor: DocumentEditor, blocks: readonly DocBlock[]): void {
  // A document cannot be without blocks, an empty one consists of an empty paragraph.
  const next = blocks.length > 0 ? toEditor(blocks) : [{ type: 'paragraph' } as const];
  editor.transact((tr) => {
    // Turning an address into a link is up to the one who writes it.
    tr.setMeta('addToHistory', false).setMeta('preventAutolink', true);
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
  const { $from } = tr.selection;
  let depth = $from.depth;
  while (depth > 0 && $from.node(depth).type.name !== 'blockContainer') depth--;
  const { id } = $from.node(depth).attrs;
  return () => {
    if (!id || !tr.mapping.mapResult($from.pos).deleted) return;
    tr.doc.descendants((node, start) => {
      if (node.attrs.id !== id) return;
      const offset = Math.min($from.pos - $from.start(depth), node.firstChild!.nodeSize - 1);
      tr.setSelection(Selection.near(tr.doc.resolve(start + 1 + offset)));
    });
  };
}
