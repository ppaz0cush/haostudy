import { Tabs as Base } from '@base-ui/react/tabs';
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
  className?: string;
}

/** The tab row only; the caller renders the content for the current value. */
export function Tabs<T extends string>({
  label,
  value,
  onValueChange,
  items,
  className,
}: TabsProps<T>) {
  return (
    <Base.Root
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      className={cn('flex shrink-0 items-center border-b border-line', className)}
    >
      <Base.List aria-label={label} activateOnFocus={false} className="flex flex-wrap gap-x-1">
        {items.map((item) => (
          <Base.Tab
            key={item.value}
            value={item.value}
            className="-mb-px flex h-8 items-center gap-1.5 border-b-2 border-transparent px-2 font-medium whitespace-nowrap text-fg-muted outline-offset-[-3px] hover:text-fg data-active:border-accent data-active:text-fg"
          >
            {item.label}
            {item.count !== undefined && (
              <span className="text-xs font-normal text-fg-faint">{item.count}</span>
            )}
          </Base.Tab>
        ))}
      </Base.List>
    </Base.Root>
  );
}
