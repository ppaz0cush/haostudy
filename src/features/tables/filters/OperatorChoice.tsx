import type { ReactNode } from 'react';
import { capitalize } from '@/shared/lib/format';
import { RadioGroup } from '@/shared/ui/RadioGroup';

interface OperatorChoiceProps<T extends string> {
  label: string;
  /** Null while nothing is asked. */
  value: T | null;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  /** How the value is chosen, below. */
  children: ReactNode;
}

/** How a filter compares, and below it with what. */
export const OperatorChoice = <T extends string>({
  label,
  value,
  options,
  onChange,
  children,
}: OperatorChoiceProps<T>) => (
  <div className="w-64">
    <RadioGroup
      label={label}
      value={value}
      options={options.map((option) => ({ ...option, label: capitalize(option.label) }))}
      onValueChange={onChange}
      className="grid grid-cols-2 gap-0.5 p-1.5"
      optionClassName="h-6 rounded-md px-2 text-left text-xs text-fg-muted hover:bg-hover hover:text-fg data-checked:bg-active data-checked:font-medium data-checked:text-fg"
    />
    {children && <div className="border-t border-line">{children}</div>}
  </div>
);
