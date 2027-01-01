import type { ReactNode } from 'react';
import type { ColorName, TextColorName } from '@/domain';
import { cn } from '../lib/cn';

/** Small colored label for topics, statuses and similar values. */
export function Tag({ tone, children }: { tone: ColorName; children: ReactNode }) {
  return (
    <span
      data-tone={tone}
      className="inline-flex h-4.5 max-w-full shrink-0 items-center gap-1 truncate rounded-sm bg-tone-bg px-1.5 text-xs font-medium text-tone-fg"
    >
      {children}
    </span>
  );
}

export function Dot({ tone, className }: { tone: TextColorName; className?: string }) {
  return (
    <span
      data-tone={tone}
      aria-hidden
      className={cn('inline-block size-2 shrink-0 rounded-full bg-tone-solid', className)}
    />
  );
}
