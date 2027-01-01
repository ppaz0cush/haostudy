import { redo, undo, type UndoResult } from '@/data';
import { toastUndo } from '@/shared/ui/toast';

let isByCanvas = false;

/**
 * For a step that changes the knowledge and the drawing (`isPossible` of `transact`): only the canvas on which it was done can take it back. Anywhere else, such as on the page
 * after the drawing was closed, only the knowledge would change, and the node would point to nothing.
 */
export const isTakenBackByCanvas = (): boolean => isByCanvas;

/** Takes back something of the knowledge, for the canvas on which it was done. Tells the user what, because he may not see it there, and says whether anything has changed. */
export function takeBackOnCanvas(
  verb: 'undone' | 'redone',
  run: () => UndoResult | null = verb === 'undone' ? undo : redo,
): boolean {
  isByCanvas = true;
  try {
    const result = run();
    toastUndo(verb, result);
    return result?.done ?? false;
  } finally {
    isByCanvas = false;
  }
}
