import type { ReactNode } from 'react';
import { useConcept } from '@/data';
import { firstLine, type Id } from '@/domain';
import { kindOf } from './engines';

interface DrawingHeaderProps {
  format?: string;
  /** The concept on whose page it is. */
  pageOf: Id | null;
  children: ReactNode;
}

export function DrawingHeader({ format, pageOf, children }: DrawingHeaderProps) {
  const name = firstLine(useConcept(pageOf)?.title ?? '');
  const kind = kindOf(format ?? '')?.label ?? 'Drawing';
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5">
      <h2 className="flex min-w-0 flex-1 items-baseline gap-2 font-medium">
        {name && <span className="truncate">{name}</span>}
        <span className={name ? 'shrink-0 font-normal text-fg-faint' : undefined}>{kind}</span>
      </h2>
      {children}
    </header>
  );
}
