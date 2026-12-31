import { copyDrawing } from '@/data';
import { copyBlocks, DRAWING_BLOCK, referencedDrawingIds, type Id } from '@/domain';
import { openDrawing } from '@/features/drawings';
import { readInside } from './DiagramBlock';
import { reportCopyFailure } from './DrawingBlock';
import type { DocumentEditor } from './editor-schema';

const DRAWING_ID = /(?<=data-drawing-id=")drw_[0-9a-z]+(?=")/g;
const INSIDE = 'data-inside';

/** The diagrams of a copied text. What is in them is hidden in one property of each. */
function findDiagrams(html: string) {
  if (!html.includes(INSIDE)) return null;
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  return { body, diagrams: [...body.querySelectorAll(`[${INSIDE}]`)] };
}

/**
 * The editor gives a new id only to what is there twice while it pastes. When somebody presses the keys twice, both copies arrive later, and one of them would get
 * the id of the original.
 */
function giveNewId(diagram: Element): void {
  const id = diagram.closest('[data-id]')?.getAttribute('data-id');
  const next = crypto.randomUUID();
  for (
    let element = diagram.closest('[data-id]');
    element?.getAttribute('data-id') === id && element;
    element = element.parentElement
  ) {
    element.setAttribute('data-id', next);
  }
}

/**
 * Pasted drawings become independent copies: each gets a record of its own before its block
 * appears. Returns false when there is no drawing in the clipboard.
 */
export function pasteDrawings(event: ClipboardEvent, editor: DocumentEditor): boolean {
  const html = event.clipboardData?.getData('blocknote/html') ?? '';
  const found = findDiagrams(html);
  const blocksOf = (diagram: Element) => readInside(diagram.getAttribute(INSIDE));
  const ids = new Set<Id>([
    ...(html.match(DRAWING_ID) ?? []),
    ...(found?.diagrams.flatMap((diagram) => referencedDrawingIds(blocksOf(diagram))) ?? []),
  ]);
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
    // Its layers and notes get ids of their own, or a change of the copy would also change the original.
    for (const diagram of found?.diagrams ?? []) {
      diagram.setAttribute(INSIDE, JSON.stringify(copyBlocks(blocksOf(diagram), copies)));
      giveNewId(diagram);
    }
    editor.pasteHTML(
      (found?.body.innerHTML ?? html).replace(DRAWING_ID, (id) => copies.get(id) ?? id),
      true,
    );
  };
  void paste();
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
