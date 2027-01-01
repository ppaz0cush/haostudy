import { CornerSigns } from '@/features/drawings';
import { cn } from '@/shared/lib/cn';

/** A node that is a concept, with the sign that it has in a drawing. */
export const ConceptNode = ({ children }: { children: string }) => (
  <span className="relative inline-block rounded-md border border-line-strong bg-raised px-3 py-0.5">
    {children}
    <CornerSigns name={children} note={undefined} conceptId="example" />
  </span>
);

/** As on a page: the look belongs to `features/notes`. */
export const NotedWords = ({ children }: { children: string }) => (
  <span data-style-type="note">{children}</span>
);

export const Arrow = ({ isDashed = false }: { isDashed?: boolean }) => (
  <svg
    role="img"
    aria-label={isDashed ? 'Dashed arrow' : 'Solid arrow'}
    viewBox="0 0 64 12"
    className={cn('h-3 w-16', isDashed ? 'text-fg-faint' : 'text-fg')}
  >
    <path
      d="M0 6h56"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeDasharray={isDashed ? '5 4' : undefined}
    />
    <path d="M55 2l8 4-8 4z" fill="currentColor" />
  </svg>
);
