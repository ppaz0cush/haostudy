import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { createPersistedStore, z } from '../lib/persisted-store';

const useFolded = createPersistedStore<{ ids: readonly string[] }>('folded-sections', {
  ids: z.array(z.string()).catch([]),
});

/** A quiet part below a text. Folding it folds the same part everywhere, and the browser remembers it. */
export function FoldingSection({
  id,
  title,
  count,
  action,
  children,
}: {
  id: string;
  title: string;
  count?: number | undefined;
  /** At the right end of its head. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const isOpen = useFolded(({ ids }) => !ids.includes(id));
  const toggle = () =>
    useFolded.setState(({ ids }) => ({
      ids: isOpen ? [...ids, id] : ids.filter((other) => other !== id),
    }));
  return (
    <section aria-label={title}>
      <div className="flex h-7 items-center gap-2">
        <h3 className="text-xs font-medium text-fg-faint">
          <button
            type="button"
            aria-expanded={isOpen}
            onClick={toggle}
            className="-ml-1 flex h-6 items-center gap-1 rounded-sm px-1 hover:bg-hover hover:text-fg"
          >
            <ChevronRight
              size={12}
              aria-hidden
              className={cn('transition-transform', isOpen && 'rotate-90')}
            />
            {title}
            {count !== undefined && count > 0 && <span className="tabular-nums">{count}</span>}
          </button>
        </h3>
        {action}
      </div>
      {isOpen && <div className="pl-4">{children}</div>}
    </section>
  );
}
