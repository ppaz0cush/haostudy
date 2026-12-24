import type { ReactNode } from 'react';

export function DrawingHeader({ children }: { children: ReactNode }) {
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
      <h2 className="flex-1 font-medium">Drawing</h2>
      {children}
    </header>
  );
}
