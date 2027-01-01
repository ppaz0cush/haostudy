import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/shared/lib/cn';

/** To another place in the app. */
export const To = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="text-accent hover:underline">
    {children}
  </Link>
);

interface PairsProps {
  /** What he looks for, and what there is to say about it. */
  rows: readonly (readonly [what: ReactNode, says: ReactNode])[];
  /** When the left side has words that may go on in a second line, and no signs. */
  isWordy?: boolean;
}

/** Everything that is looked up has the same look: at the left what it is called or looks like. */
export const Pairs = ({ rows, isWordy = false }: PairsProps) => (
  <dl
    className={cn(
      'grid gap-x-5 text-base',
      isWordy ? 'grid-cols-[2fr_3fr]' : 'grid-cols-[max-content_1fr]',
    )}
  >
    {rows.map(([what, says], row) => (
      <div
        key={row}
        className="col-span-full grid grid-cols-subgrid items-center border-b border-line py-1.5"
      >
        <dt className="font-medium">{what}</dt>
        <dd className="text-fg-muted">{says}</dd>
      </div>
    ))}
  </dl>
);
