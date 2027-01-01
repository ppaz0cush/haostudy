import type { ReactNode } from 'react';
import { kindOf } from './engines';

export function DrawingHeader({ format, children }: { format?: string; children: ReactNode }) {
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
      <h2 className="flex-1 font-medium">{kindOf(format ?? '')?.label ?? 'Drawing'}</h2>
      {children}
    </header>
  );
}
