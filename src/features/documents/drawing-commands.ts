import { copyDrawing } from '@/data';
import { DRAWING_BLOCK, type Id } from '@/domain';
import { openDrawing } from '@/features/drawings';
import { reportCopyFailure } from './DrawingBlock';
import type { DocumentEditor } from './editor-schema';

const DRAWING_ID = /(?<=data-drawing-id=")drw_[0-9a-z]+(?=")/g;

/**
 * The editor gives a new id only to what is there twice while it pastes. When somebody presses the keys twice, both copies arrive later, and one of them would have
 * the ids of the original: deleting the copy would delete that instead.
 */
function renewIds(body: Element): void {
  const next = new Map<string, string>();
  for (const element of body.querySelectorAll('[data-id]')) {
    const id = element.getAttribute('data-id')!;
    // A block has two elements with the same id.
    next.set(id, next.get(id) ?? crypto.randomUUID());
    element.setAttribute('data-id', next.get(id)!);
  }
}

/**
 * Pasted drawings become independent copies: each gets a record of its own before its block
 * appears. Returns false when there is no drawing in the clipboard.
 */
export function pasteDrawings(event: ClipboardEvent, editor: DocumentEditor): boolean {
  const html = event.clipboardData?.getData('blocknote/html') ?? '';
  if (!html.includes('drw_')) return false;
  const ids = new Set<Id>(html.match(DRAWING_ID));
  if (ids.size === 0) return false;
  const paste = async () => {
    const copies = new Map<Id, Id>();
    for (const id of ids) {
      try {
        copies.set(id, await copyDrawing(id));
      } catch (error) {
        // The rest must still arrive. The block itself says that its drawing is missing.
        reportCopyFailure(error);
      }
    }
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    renewIds(body);
    editor.pasteHTML(
      body.innerHTML.replace(DRAWING_ID, (id) => copies.get(id) ?? id),
      true,
    );
  };
  void paste();
  return true;
}

/** Opens the drawing whose block is selected as a whole. Returns false when there is none. */
export function openSelectedDrawing(editor: DocumentEditor, pageOf: Id): boolean {
  if (!editor.isFocused()) return false;
  const { block } = editor.getTextCursorPosition();
  if (block.type !== DRAWING_BLOCK) return false;
  openDrawing(block.props.drawingId, pageOf);
  return true;
}
