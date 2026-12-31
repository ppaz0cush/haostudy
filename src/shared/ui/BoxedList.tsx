import type { ReactNode } from 'react';

interface BoxedListProps {
  label: string;
  count: number;
  /** Stands in front of the label. */
  lead?: ReactNode;
  children: ReactNode;
}

/** A list in a dialog that scrolls on its own, below its name and its length. */
export function BoxedList({ label, count, lead, children }: BoxedListProps) {
  return (
    <section>
      <h3 className="mb-1 flex items-center gap-2 text-xs font-medium text-fg-faint">
        {lead}
        {label} · {count.toLocaleString('en')}
      </h3>
      <ul
        aria-label={label}
        className="max-h-44 overflow-y-auto rounded-md border border-line px-3 py-1"
      >
        {children}
      </ul>
    </section>
  );
}
