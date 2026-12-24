import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { openMenu } from './overlays';
import type { MenuItem } from './menu-types';

/** One "label: value" line in a detail panel. */
export function Property({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-7 grid-cols-[7.5rem_1fr] items-start">
      <span className="flex h-7 items-center gap-1.5 text-fg-faint">
        <Icon size={13} aria-hidden />
        {label}
      </span>
      <div className="flex min-h-7 min-w-0 items-center">{children}</div>
    </div>
  );
}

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

export interface Choice<T> {
  value: T;
  label: string;
  tone?: MenuItem['tone'];
  hint?: string;
}

/** Opens a menu that picks one of a few fixed values. */
export function openChoices<T>(
  anchor: HTMLElement,
  choices: readonly Choice<T>[],
  current: T | undefined,
  onSelect: (value: T) => void,
): void {
  openMenu(
    anchor,
    choices.map(({ value, ...choice }) => ({
      ...choice,
      checked: value === current,
      onSelect: () => onSelect(value),
    })),
  );
}
