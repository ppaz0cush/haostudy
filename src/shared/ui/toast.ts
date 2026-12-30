import { Toast } from '@base-ui/react/toast';
import { UI } from '../config/ui-config';
import { undoMessage, type UndoOutcome } from './undo-message';

export const toastManager = Toast.createToastManager();

type ToastAction = (() => UndoOutcome | null | void) & {
  /** False once there is nothing left to do, for example because the step was undone with the keyboard. */
  isPossible?: () => boolean;
};

/** The messages on the screen that offer something which can become pointless. */
const offers = new Map<string, () => boolean>();

interface ToastOptions {
  title: string;
  description?: string;
  /**
   * Runs once and closes the toast. Mostly used for Undo: when that keeps everything, the user is
   * told, so that nobody believes it was undone.
   */
  action?: { label: string; onClick: ToastAction };
  /** Toasts with the same id replace each other. */
  id?: string;
}

export function toast({ title, description, action, id }: ToastOptions): void {
  const toastId: string = toastManager.add({
    ...(id ? { id } : {}),
    title,
    description,
    timeout: UI.toastDuration,
    onRemove: () => offers.delete(toastId),
    // Also without one: otherwise the button of the toast that this one replaces would stay.
    actionProps: action && {
      children: action.label,
      onClick: () => {
        const outcome = action.onClick();
        toastManager.close(toastId);
        if (outcome && !outcome.done) toastUndo('undone', outcome);
      },
    },
  });
  if (action?.onClick.isPossible) offers.set(toastId, action.onClick.isPossible);
}

/** Says what undo or redo did, and nothing when there was nothing to do. */
export function toastUndo(verb: 'undone' | 'redone', outcome: UndoOutcome | null): void {
  if (!outcome) return;
  for (const [id, isPossible] of offers) if (!isPossible()) toastManager.close(id);
  toast(undoMessage(verb, outcome));
}
