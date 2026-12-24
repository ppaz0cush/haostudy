import { copyDrawing } from '@/data';
import { DRAWING_BLOCK, type Id } from '@/domain';
import { openDrawing } from '@/features/drawings';
import { reportCopyFailure } from './DrawingBlock';
import type { DocumentEditor } from './editor-schema';

const DRAWING_ID = /drw_[0-9a-z]+/g;

/**
 * Pasted drawings become independent copies: each gets a record of its own before its block
 * appears. Returns false when there is no drawing in the clipboard.
 */
export function pasteDrawings(event: ClipboardEvent, editor: DocumentEditor): boolean {
  const html = event.clipboardData?.getData('blocknote/html') ?? '';
  if (!html.includes(`data-content-type="${DRAWING_BLOCK}"`)) return false;
  const paste = async () => {
    const copies = new Map<Id, Id>();
    for (const id of new Set(html.match(DRAWING_ID))) copies.set(id, await copyDrawing(id));
    const withCopies = html.replace(DRAWING_ID, (id) => copies.get(id) ?? id);
    editor.pasteHTML(withCopies, true);
  };
  paste().catch(reportCopyFailure);
  return true;
}

/** Opens the drawing whose block is selected as a whole. Returns false when there is none. */
export function openSelectedDrawing(editor: DocumentEditor): boolean {
  if (!editor.isFocused()) return false;
  const { block } = editor.getTextCursorPosition();
  if (block.type !== DRAWING_BLOCK) return false;
  openDrawing(block.props.drawingId);
  return true;
}
