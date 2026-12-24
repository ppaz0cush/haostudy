import { X, type LucideIcon } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import type { ColorName } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import { Checkbox } from '@/shared/ui/controls';
import { openPopover } from '@/shared/ui/overlays';
import { Dot } from '@/shared/ui/Tag';

interface FilterButtonProps {
  icon: LucideIcon;
  label: string;
  /** What is currently chosen, e.g. "Redis, Kafka". Empty when the filter is off. */
  summary: string;
  onOpen: (anchor: HTMLElement) => void;
  onClear: () => void;
}

/** One filterable property. Always visible, so a filter is a single click away. */
export function FilterButton({ icon: Icon, label, summary, onOpen, onClear }: FilterButtonProps) {
  const active = summary !== '';
  return (
    <span
      className={cn(
        'flex h-6.5 shrink-0 items-center rounded-md border text-xs',
        active
          ? 'border-accent/40 bg-accent-soft text-accent'
          : 'border-dashed border-line text-fg-muted',
      )}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={active ? `${label}: ${summary}` : `Filter by ${label.toLowerCase()}`}
        onClick={(event) => onOpen(event.currentTarget.parentElement!)}
        className="flex h-full items-center gap-1.5 rounded-md px-2 hover:text-fg"
      >
        <Icon size={12} aria-hidden />
        {label}
        {active && <span className="max-w-44 truncate font-medium">{summary}</span>}
      </button>
      {active && (
        <button
          type="button"
          aria-label={`Clear ${label.toLowerCase()} filter`}
          onClick={onClear}
          className="flex h-full items-center rounded-md pr-1.5 hover:text-fg"
        >
          <X size={12} aria-hidden />
        </button>
      )}
    </span>
  );
}

export interface ChoiceOption<T> {
  value: T;
  label: string;
  tone?: ColorName;
}

/** Check list for a property with a few fixed values. Stays open for several choices. */
export function openChoiceFilter<T extends string | number>(
  anchor: HTMLElement,
  options: readonly ChoiceOption<T>[],
  value: Live<readonly T[]>,
  onChange: (value: T[]) => void,
): void {
  openPopover(anchor, () => <ChoiceList options={options} value={value} onChange={onChange} />);
}

function ChoiceList<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly ChoiceOption<T>[];
  value: Live<readonly T[]>;
  onChange: (value: T[]) => void;
}) {
  const chosen = useLive(value);
  return (
    <div className="flex min-w-44 flex-col p-1">
      {options.map((option) => (
        <label
          key={option.value}
          className="flex h-7 items-center gap-2 rounded-md px-2 select-none hover:bg-active"
        >
          <Checkbox
            label={option.label}
            checked={chosen.includes(option.value)}
            onCheckedChange={(checked) =>
              onChange(
                checked
                  ? [...chosen, option.value]
                  : chosen.filter((item) => item !== option.value),
              )
            }
          />
          {option.tone && <Dot tone={option.tone} />}
          {option.label}
        </label>
      ))}
    </div>
  );
}
