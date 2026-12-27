import { Dialog as Base } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn';

interface DialogProps {
  open: boolean;
  /** Without it, the dialog cannot be closed, and nothing else can be done meanwhile. */
  onOpenChange?: (open: boolean) => void;
  title: string;
  /** Keeps the title for screen readers only, e.g. in the command palette. */
  hideTitle?: boolean;
  description?: string;
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  hideTitle,
  description,
  footer,
  className,
  children,
}: DialogProps) {
  return (
    <Base.Root open={open} onOpenChange={(isOpen) => onOpenChange?.(isOpen)}>
      <Base.Portal>
        <ReturnFocus />
        <Base.Backdrop className="fixed inset-0 z-40 bg-scrim" />
        <Base.Popup
          data-overlay={onOpenChange ? '' : 'full'}
          className={cn(
            'fixed top-[14vh] left-1/2 z-40 flex max-h-[74vh] w-[min(27rem,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-lg bg-raised shadow-popup outline-none',
            className,
          )}
        >
          {hideTitle ? (
            <Base.Title className="sr-only">{title}</Base.Title>
          ) : (
            <header className="flex items-start gap-3 px-4 pt-3.5 pb-2">
              <div className="min-w-0 flex-1 wrap-anywhere">
                <Base.Title className="text-lg font-semibold">{title}</Base.Title>
                {description && (
                  <Base.Description className="mt-1 text-fg-muted">{description}</Base.Description>
                )}
              </div>
              {onOpenChange && (
                <Base.Close
                  aria-label="Close"
                  className="-mr-1.5 rounded-md p-1 text-fg-faint hover:bg-hover hover:text-fg"
                >
                  <X size={16} aria-hidden />
                </Base.Close>
              )}
            </header>
          )}
          {children}
          {footer && <footer className="flex justify-end gap-2 px-4 pt-2 pb-3.5">{footer}</footer>}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}

/**
 * Whoever opened the dialog gets the focus back. Base UI does that as well, but it looks too late when something in
 * the dialog has `autoFocus`, and the keyboard would start at the top of the page again.
 */
function ReturnFocus() {
  const [opener] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      const isLost = document.activeElement === document.body;
      if (isLost && opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    },
    [opener],
  );
  return null;
}
