import { documentToPlainText, type Id } from '@/domain';
import { fromEditor, type DocumentEditor } from './editor-schema';

/**
 * Puts the cursor below a file that was just inserted, into an empty line. The editor would leave it above, or select the
 * file and then ignore every letter. `url` is where the file is, if the block does not know it yet.
 */
export function continueBelow(editor: DocumentEditor, blockId: Id, url?: string): void {
  if (!editor.getBlock(blockId)) return;
  const next = editor.getNextBlock(blockId);
  const isEmptyLine =
    next?.type === 'paragraph' && documentToPlainText(fromEditor([next])).trim() === '';
  editor.transact((transaction) => {
    // To the undo history, this looks like a part of what inserted the file, and disappears with it.
    transaction.setMeta('appendedTransaction', transaction);
    const line = isEmptyLine
      ? next
      : editor.insertBlocks([{ type: 'paragraph' }], blockId, 'after')[0]!;
    editor.setTextCursorPosition(line, 'start');
    // At the end, because the editor does the same right after this. That way, it is not a step of its own for undo.
    if (url) editor.updateBlock(blockId, { props: { url } });
  });
}

/**
 * Puts the cursor behind the last letter. False if there is nothing to go on in, as after a table: that needs a new line.
 */
export function continueLastLine(editor: DocumentEditor): boolean {
  let last = editor.document.at(-1);
  while (last?.children.length) last = last.children.at(-1);
  if (!last || last.type === 'codeBlock' || !Array.isArray(last.content)) return false;
  editor.setTextCursorPosition(last, 'end');
  editor.focus();
  return true;
}
