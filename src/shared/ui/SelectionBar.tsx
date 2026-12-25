import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { SHORTCUTS, useShortcut } from '../shortcuts';
import { IconButton } from './Button';

/** Replaces a table's filter row while rows are selected. */
export function SelectionBar({
  label,
  onClear,
  children,
}: {
  label: string;
  onClear: () => void;
  children: ReactNode;
}) {
  useShortcut(SHORTCUTS.closePanel.keys, onClear, { outsidePanel: true });
  return (
    <div
      role="toolbar"
      aria-label="Actions for the selection"
      className="flex min-h-11 shrink-0 flex-wrap items-center gap-1.5 bg-accent-soft px-3 py-1.5"
    >
      <span className="mr-1 font-medium text-accent">{label} selected</span>
      {children}
      <IconButton
        icon={X}
        label="Clear selection"
        shortcut={SHORTCUTS.closePanel.keys}
        onClick={onClear}
        className="ml-auto"
      />
    </div>
  );
}
