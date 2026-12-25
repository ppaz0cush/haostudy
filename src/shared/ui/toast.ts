import { Toast } from '@base-ui/react/toast';
import { UI } from '../config/ui-config';
import { undoMessage, type UndoOutcome } from './undo-message';

export const toastManager = Toast.createToastManager();

interface ToastOptions {
  title: string;
  description?: string;
  /**
   * Runs once and closes the toast. Mostly used for Undo: when that keeps everything, the user is
   * told, so that nobody believes it was undone.
   */
  action?: { label: string; onClick: () => UndoOutcome | null | void };
  /** Toasts with the same id replace each other. */
  id?: string;
}

export function toast({ title, description, action, id }: ToastOptions): void {
  const toastId = toastManager.add({
    ...(id ? { id } : {}),
    title,
    description,
    timeout: UI.toastDuration,
    ...(action
      ? {
          actionProps: {
            children: action.label,
            onClick: () => {
              const outcome = action.onClick();
              toastManager.close(toastId);
              if (outcome && !outcome.done) toastUndo('undone', outcome);
            },
          },
        }
      : {}),
  });
}

/** Says what undo or redo did, and nothing when there was nothing to do. */
export function toastUndo(verb: 'undone' | 'redone', outcome: UndoOutcome | null): void {
  if (outcome) toast(undoMessage(verb, outcome));
}
