import { Combobox } from '@base-ui/react/combobox';
import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { rankByText, type ColorName } from '@/domain';
import { UI } from '../config/ui-config';
import { cn } from '../lib/cn';
import { Dot } from './Tag';

export interface Option {
  value: string;
  label: string;
  tone?: ColorName;
  hint?: string;
}

const CREATE = '\0create';

interface OptionPickerProps {
  label: string;
  options: readonly Option[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  /** Choosing replaces the value and calls `onDone` when false. Defaults to true. */
  multiple?: boolean;
  onDone?: () => void;
  onCreate?: (name: string) => void;
  placeholder?: string;
}

/** Searchable list for choosing topics, concepts and other named things. Used inside popovers. */
export function OptionPicker({
  label,
  options,
  value,
  onChange,
  multiple = true,
  onDone,
  onCreate,
  placeholder = 'Search…',
}: OptionPickerProps) {
  const [query, setQuery] = useState('');
  // Selected options come first, in the order they had when the picker opened.
  const [pinned] = useState(() => new Set(value));
  const byValue = new Map(options.map((option) => [option.value, option]));

  const matches = query.trim()
    ? rankByText(options, query, (option) => option.label, UI.picker.maxOptions)
    : [
        ...options.filter((option) => pinned.has(option.value)),
        ...options.filter((option) => !pinned.has(option.value)),
      ].slice(0, UI.picker.maxOptions);
  const name = query.trim();
  const canCreate =
    onCreate &&
    name !== '' &&
    !options.some((option) => option.label.toLowerCase() === name.toLowerCase());
  const items = [...matches.map((option) => option.value), ...(canCreate ? [CREATE] : [])];

  const select = (next: string[]) => {
    if (next.includes(CREATE)) {
      onCreate?.(name);
      setQuery('');
    } else if (multiple) {
      onChange(next);
    } else {
      const added = next.find((item) => !value.includes(item));
      if (added) onChange([added]);
    }
    if (!multiple) onDone?.();
  };

  return (
    <Combobox.Root
      inline
      open
      multiple
      autoHighlight
      filter={null}
      items={items}
      value={[...value]}
      onValueChange={select}
      inputValue={query}
      onInputValueChange={(next, details) => {
        if (details.reason !== 'item-press') setQuery(next);
      }}
    >
      <div className="flex max-h-[min(20rem,var(--available-height,20rem))] w-64 flex-col">
        <div className="border-b border-line p-1.5">
          <Combobox.Input
            aria-label={label}
            placeholder={placeholder}
            autoFocus
            className="h-7 w-full bg-transparent px-1.5 outline-none"
          />
        </div>
        <Combobox.Empty className="px-3 py-3 text-fg-faint empty:hidden">No matches</Combobox.Empty>
        <Combobox.List className="min-h-0 flex-1 overflow-y-auto p-1 empty:hidden">
          {(item: string) => {
            const option = byValue.get(item);
            return (
              <Combobox.Item
                key={item}
                value={item}
                className="flex min-h-7 items-center gap-2 rounded-md px-2 py-1 outline-none select-none data-highlighted:bg-active"
              >
                {option ? (
                  <>
                    {option.tone && <Dot tone={option.tone} />}
                    <span className="flex-1 truncate">{option.label}</span>
                    {option.hint && <span className="text-xs text-fg-faint">{option.hint}</span>}
                    <Check
                      size={14}
                      aria-hidden
                      className={cn('text-accent', !value.includes(item) && 'invisible')}
                    />
                  </>
                ) : (
                  <>
                    <Plus size={14} aria-hidden className="text-fg-muted" />
                    <span className="truncate">
                      Create “<strong className="font-medium">{name}</strong>”
                    </span>
                  </>
                )}
              </Combobox.Item>
            );
          }}
        </Combobox.List>
      </div>
    </Combobox.Root>
  );
}
