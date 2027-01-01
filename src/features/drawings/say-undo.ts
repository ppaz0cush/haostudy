import type { UndoResult } from '@/data';
import { toastUndo } from '@/shared/ui/toast';

/** Tells the user what undo did to the knowledge, which he may not see on the canvas, and says whether it did anything. */
export function sayUndo(verb: 'undone' | 'redone', result: UndoResult | null): boolean {
  toastUndo(verb, result);
  return result?.done ?? false;
}
