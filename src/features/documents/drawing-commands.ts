import { copyDrawing } from '@/data';
import { copyBlocks, DRAWING_BLOCK, referencedDrawingIds, type Id } from '@/domain';
import { openDrawing } from '@/features/drawings';
import { readInside } from './DiagramBlock';
import { reportCopyFailure } from './DrawingBlock';
import type { DocumentEditor } from './editor-schema';

const DRAWING_ID = /(?<=data-drawing-id=")drw_[0-9a-z]+(?=")/g;
const INSIDE = 'data-inside';

/** The blocks of a copied text. What is in its diagrams is hidden in one property of each. */
function readCopied(html: string) {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  return { body, diagrams: [...body.querySelectorAll(`[${INSIDE}]`)] };
}

/**
 * The editor gives a new id only to what is there twice while it pastes. When somebody presses the keys twice, both copies arrive later, and one of them would have
 * the ids of the original: deleting the copy would delete that instead. What was cut out keeps its ids, and so the links to it.
 */
function renewIds(body: Element, isTaken: (id: string) => boolean): void {
  const next = new Map<string, string>();
  for (const element of body.querySelectorAll('[data-id]')) {
    const id = element.getAttribute('data-id')!;
    if (!isTaken(id)) continue;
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
  const found = readCopied(html);
  const blocksOf = (diagram: Element) => readInside(diagram.getAttribute(INSIDE));
  const ids = new Set<Id>([
    ...(html.match(DRAWING_ID) ?? []),
    ...found.diagrams.flatMap((diagram) => referencedDrawingIds(blocksOf(diagram))),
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
    for (const diagram of found.diagrams) {
      diagram.setAttribute(INSIDE, JSON.stringify(copyBlocks(blocksOf(diagram), copies)));
    }
    const blockIds = new Set(
      found.diagrams.map((diagram) => diagram.closest('[data-id]')?.getAttribute('data-id')),
    );
    renewIds(found.body, (id) => blockIds.has(id) || editor.getBlock(id) !== undefined);
    editor.pasteHTML(
      found.body.innerHTML.replace(DRAWING_ID, (id) => copies.get(id) ?? id),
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
