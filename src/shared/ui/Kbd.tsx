import type { ReactNode } from 'react';

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-sm border border-line px-1 py-px text-2xs font-medium whitespace-nowrap text-fg-faint">
      {children}
    </kbd>
  );
}
