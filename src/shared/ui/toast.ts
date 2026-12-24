import { Toast } from '@base-ui/react/toast';
import { UI } from '../config/ui-config';

export const toastManager = Toast.createToastManager();

interface ToastOptions {
  title: string;
  description?: string;
  /** Runs once and closes the toast. Mostly used for Undo. */
  action?: { label: string; onClick: () => void };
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
              action.onClick();
              toastManager.close(toastId);
            },
          },
        }
      : {}),
  });
}
