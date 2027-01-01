import type { ReactNode } from 'react';
import { MINDMAP_FORMAT } from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { kindOf } from './engines';

export function DrawingHeader({ format, children }: { format?: string; children: ReactNode }) {
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
      <h2 className="flex-1 font-medium">{nameOf(format)}</h2>
      {children}
    </header>
  );
}

const nameOf = (format: string | undefined): string => {
  if (IS_NEW && format) return kindOf(format)?.label ?? 'Drawing';
  return format === MINDMAP_FORMAT ? 'Mindmap' : 'Drawing';
};
