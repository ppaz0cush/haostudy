import { Tabs as Base } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface TabItem<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string> {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  items: readonly TabItem<T>[];
  /** Placed at the end of the tab row. */
  actions?: ReactNode;
  className?: string;
}

/** The tab row only; the caller renders the content for the current value. */
export function Tabs<T extends string>({
  label,
  value,
  onValueChange,
  items,
  actions,
  className,
}: TabsProps<T>) {
  return (
    <Base.Root
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      className={cn('flex shrink-0 items-center border-b border-line', className)}
    >
      <Base.List aria-label={label} activateOnFocus={false} className="flex gap-1">
        {items.map((item) => (
          <Base.Tab
            key={item.value}
            value={item.value}
            className="-mb-px flex h-8 items-center gap-1.5 border-b-2 border-transparent px-2 font-medium text-fg-muted outline-offset-[-3px] hover:text-fg data-active:border-accent data-active:text-fg"
          >
            {item.label}
            {item.count !== undefined && (
              <span className="text-xs font-normal text-fg-faint">{item.count}</span>
            )}
          </Base.Tab>
        ))}
      </Base.List>
      {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
    </Base.Root>
  );
}
