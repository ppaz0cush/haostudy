import { X, type LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';
import { useLive, type Live } from '../lib/live';
import type { Choice } from './choices';
import { Checkbox } from './controls';
import { openPopover } from './overlays';
import { Dot } from './Tag';
import { Tooltip } from './Tooltip';

interface FilterButtonProps {
  icon: LucideIcon;
  label: string;
  /** Says what the button does while the filter is off. Defaults to "Filter by …". */
  title?: string;
  /** What is currently chosen, e.g. "Redis, Kafka". Empty when the filter is off. */
  summary: string;
  onOpen: (anchor: HTMLElement) => void;
  onClear: () => void;
  /** One that is used less. It becomes an icon first, so that the others keep their names and all of them fit into one line. */
  isMinor?: boolean;
}

const look = (active: boolean) =>
  cn(
    'flex h-6.5 shrink-0 items-center rounded-md border text-xs',
    active
      ? 'border-accent/40 bg-accent-soft text-accent'
      : 'border-dashed border-line text-fg-muted',
  );

/** Something that is only on or off, next to filters. */
export function FilterToggle({
  isOn,
  className,
  ...props
}: ComponentProps<'button'> & { isOn: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      className={cn(look(isOn), 'gap-1.5 px-2 hover:text-fg', className)}
      {...props}
    />
  );
}

/**
 * One filterable property. Always visible, so a filter is a single click away. Next to a side panel, those that are not
 * in use are only icons: a second line would move the table away from the pointer that just opened a row.
 */
export function FilterButton({
  icon: Icon,
  label,
  title,
  summary,
  onOpen,
  onClear,
  isMinor = false,
}: FilterButtonProps) {
  const active = summary !== '';
  const name = active ? `${label}: ${summary}` : (title ?? `Filter by ${label.toLowerCase()}`);
  return (
    <span className={look(active)}>
      <Tooltip label={name}>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={name}
          onClick={(event) => onOpen(event.currentTarget.parentElement!)}
          className="flex h-full items-center gap-1.5 rounded-md px-2 hover:text-fg"
        >
          <Icon size={12} aria-hidden />
          <span className={cn(!active && (isMinor ? '@max-[86rem]:sr-only' : '@max-5xl:sr-only'))}>
            {label}
          </span>
          {active && <span className="max-w-44 truncate font-medium">{summary}</span>}
        </button>
      </Tooltip>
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

interface ChoiceListProps<T, V> {
  options: readonly Choice<T>[];
  value: V;
  onChange: (value: T[]) => void;
}

export const openChoiceList = <T extends string | number>(
  anchor: HTMLElement,
  list: ChoiceListProps<T, Live<readonly T[]>>,
): void => openPopover(anchor, () => <LiveChoiceList {...list} />);

/** The filter for a property with a few fixed values. Its list stays open for several choices. */
export function ChoiceFilter<T extends string | number>({
  icon,
  label,
  ...list
}: Pick<FilterButtonProps, 'icon' | 'label'> & ChoiceListProps<T, Live<readonly T[]>>) {
  const chosen = useLive(list.value);
  return (
    <FilterButton
      icon={icon}
      label={label}
      summary={list.options
        .filter(({ value }) => chosen.includes(value))
        .map((option) => option.label)
        .join(', ')}
      onOpen={(anchor) => openChoiceList(anchor, list)}
      onClear={() => list.onChange([])}
    />
  );
}

function LiveChoiceList<T extends string | number>({
  value,
  ...props
}: ChoiceListProps<T, Live<readonly T[]>>) {
  return <ChoiceList value={useLive(value)} {...props} />;
}

export function ChoiceList<T extends string | number>({
  options,
  value,
  onChange,
}: ChoiceListProps<T, readonly T[]>) {
  return (
    <div className="flex min-w-44 flex-col p-1">
      {options.map((option) => (
        <label
          key={option.value}
          className="flex h-7 items-center gap-2 rounded-md px-2 select-none hover:bg-active"
        >
          <Checkbox
            label={option.label}
            checked={value.includes(option.value)}
            onCheckedChange={(checked) =>
              onChange(
                checked ? [...value, option.value] : value.filter((item) => item !== option.value),
              )
            }
          />
          {option.tone && <Dot tone={option.tone} />}
          <span title={option.label} className="truncate">
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
}
