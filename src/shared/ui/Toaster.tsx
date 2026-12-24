import { Toast } from '@base-ui/react/toast';
import { X } from 'lucide-react';
import { toastManager } from './toast';

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((item) => (
    <Toast.Root
      key={item.id}
      toast={item}
      className="flex w-full items-center gap-3 rounded-lg bg-raised py-2 pr-2 pl-3.5 shadow-popup transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0"
    >
      <Toast.Content className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0 flex-1">
          <Toast.Title className="truncate font-medium" />
          <Toast.Description className="text-xs text-fg-muted" />
        </div>
        {item.actionProps && (
          <Toast.Action className="h-7 rounded-md px-2.5 font-medium text-accent hover:bg-accent-soft" />
        )}
      </Toast.Content>
      <Toast.Close aria-label="Dismiss" className="rounded-md p-1 text-fg-faint hover:text-fg">
        <X size={14} aria-hidden />
      </Toast.Close>
    </Toast.Root>
  ));
}

export function Toaster() {
  return (
    <Toast.Provider toastManager={toastManager} limit={4}>
      <Toast.Portal>
        <Toast.Viewport className="fixed bottom-4 left-1/2 z-60 flex w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2 outline-none">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
