import type { LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { ANY_DATE, type DateFilter } from '@/domain';
import { cn } from '../lib/cn';
import { formatDay } from '../lib/format';
import { useLive, type Live } from '../lib/live';
import { FilterButton } from './FilterButton';
import { Input } from './Input';
import { openPopover } from './overlays';

const PERIODS = [
  { days: 1, label: 'Today' },
  { days: 7, label: 'Last 7 days' },
  { days: 30, label: 'Last 30 days' },
] as const;

/** “Last 7 days”. Empty for any time. */
export function describeDates(filter: DateFilter): string {
  if (filter.type === 'any') return '';
  if (filter.type === 'last')
    return PERIODS.find(({ days }) => days === filter.days)?.label ?? `Last ${filter.days} days`;
  const { from, to } = filter;
  if (from && to) return `${formatDay(from)} – ${formatDay(to)}`;
  return from ? `Since ${formatDay(from)}` : to ? `Until ${formatDay(to)}` : '';
}

/** Without a limit, the browser takes years with more digits, which no filter understands. */
const LAST_DAY = '9999-12-31';

interface DateFilterButtonProps {
  icon: LucideIcon;
  label: string;
  value: Live<DateFilter>;
  onChange: (value: DateFilter) => void;
  /** Among many others, it is only an icon in a small window. */
  isMinor?: boolean;
}

/** Shows only what is from a time, such as the last seven days or between two dates. */
export function DateFilterButton({
  icon,
  label,
  value,
  onChange,
  isMinor = true,
}: DateFilterButtonProps) {
  const current = useLive(value);
  return (
    <FilterButton
      icon={icon}
      label={label}
      summary={describeDates(current)}
      onOpen={(anchor) => openDates(anchor, { label, value, onChange })}
      onClear={() => onChange(ANY_DATE)}
      isMinor={isMinor}
    />
  );
}

interface DatePeriodsProps<V> {
  label: string;
  value: V;
  onChange: (value: DateFilter) => void;
  onDone: () => void;
}

const LivePeriods = ({ value, ...props }: DatePeriodsProps<Live<DateFilter>>) => (
  <DatePeriods value={useLive(value)} {...props} />
);

export const openDates = (
  anchor: HTMLElement,
  dates: Omit<DatePeriodsProps<Live<DateFilter>>, 'onDone'>,
): void => openPopover(anchor, (close) => <LivePeriods {...dates} onDone={close} />);

/** What is in its popover. */
export function DatePeriods({
  label,
  value: current,
  onChange,
  onDone,
}: DatePeriodsProps<DateFilter>) {
  const fields = useId();
  const { from, to } = current.type === 'between' ? current : { from: null, to: null };
  const between = (next: { from: string | null; to: string | null }) =>
    onChange(next.from || next.to ? { type: 'between', ...next } : ANY_DATE);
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
            max={to ?? LAST_DAY}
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
            max={LAST_DAY}
            value={to ?? ''}
            onChange={({ target }) => between({ from, to: target.value || null })}
          />
        </div>
      </div>
    </div>
  );
}
