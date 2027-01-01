import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

/** A value that opens its choices when clicked. Looks like text until hovered. */
export function ValueButton({
  label,
  onOpen,
  children,
  className,
}: {
  label: string;
  onOpen: (anchor: HTMLElement) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      onClick={(event) => onOpen(event.currentTarget)}
      className={cn(
        '-mx-1 flex min-h-6.5 max-w-full flex-wrap items-center gap-1 rounded-sm px-1 py-0.5 text-left hover:bg-hover',
        className,
      )}
    >
      {children}
    </button>
  );
}
