import { useId } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { ArticleFilter, DateFilter } from '@/domain';
import { live, useLive, type Live } from '@/shared/lib/live';
import { FilterButton } from '@/shared/ui/FilterButton';
import { Input } from '@/shared/ui/Input';
import { openPopover } from '@/shared/ui/overlays';
import { cn } from '@/shared/lib/cn';
import { setArticleFilter, useArticleList } from './wiki-view';

const PERIODS = [
  { days: 1, label: 'Today' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
] as const;

const dayName = (day: string): string =>
  new Date(`${day}T00:00`).toLocaleDateString('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function describe(filter: DateFilter): string {
  if (filter.type === 'any') return '';
  if (filter.type === 'last')
    return PERIODS.find(({ days }) => days === filter.days)?.label ?? `Last ${filter.days} days`;
  const { from, to } = filter;
  if (from && to) return `${dayName(from)} – ${dayName(to)}`;
  return from ? `Since ${dayName(from)}` : to ? `Until ${dayName(to)}` : '';
}

interface DateFilterButtonProps {
  icon: LucideIcon;
  label: string;
  field: 'created' | 'modified';
}

/** Shows only what is from a time, such as the last seven days or between two dates. */
export function DateFilterButton({ icon, label, field }: DateFilterButtonProps) {
  const value = useArticleList((state) => state.filter[field]);
  const change = (next: DateFilter) =>
    setArticleFilter({ [field]: next } satisfies Partial<ArticleFilter>);
  return (
    <FilterButton
      icon={icon}
      label={label}
      summary={describe(value)}
      onOpen={(anchor) =>
        openPopover(anchor, (close) => (
          <Periods
            label={label}
            value={live(useArticleList, (state) => state.filter[field])}
            onChange={change}
            onDone={close}
          />
        ))
      }
      onClear={() => change({ type: 'any' })}
    />
  );
}

function Periods({
  label,
  value,
  onChange,
  onDone,
}: {
  label: string;
  value: Live<DateFilter>;
  onChange: (value: DateFilter) => void;
  onDone: () => void;
}) {
  const fields = useId();
  const current = useLive(value);
  const { from, to } = current.type === 'between' ? current : { from: null, to: null };
  const between = (next: { from: string | null; to: string | null }) =>
    onChange(next.from || next.to ? { type: 'between', ...next } : { type: 'any' });
  return (
    <div role="group" aria-label={label} className="flex w-60 flex-col p-1.5">
      {PERIODS.map(({ days, label: name }) => {
        const isChosen = current.type === 'last' && current.days === days;
        return (
          <button
            key={days}
            type="button"
            aria-pressed={isChosen}
            onClick={() => {
              onChange({ type: 'last', days });
              onDone();
            }}
            className={cn(
              'flex h-7 items-center rounded-md px-2 text-left hover:bg-hover',
              isChosen && 'bg-active font-medium',
            )}
          >
            {name}
          </button>
        );
      })}
      <div className="mt-1.5 flex flex-col gap-1.5 border-t border-line px-2 pt-2.5 pb-1">
        <div className="grid grid-cols-[3rem_1fr] items-center">
          <label htmlFor={`${fields}-from`} className="text-fg-muted">
            From
          </label>
          <Input
            id={`${fields}-from`}
            type="date"
            max={to ?? undefined}
            value={from ?? ''}
            onChange={({ target }) => between({ from: target.value || null, to })}
          />
        </div>
        <div className="grid grid-cols-[3rem_1fr] items-center">
          <label htmlFor={`${fields}-to`} className="text-fg-muted">
            To
          </label>
          <Input
            id={`${fields}-to`}
            type="date"
            min={from ?? undefined}
            value={to ?? ''}
            onChange={({ target }) => between({ from, to: target.value || null })}
          />
        </div>
      </div>
    </div>
  );
}
