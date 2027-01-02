import { Radio } from '@base-ui/react/radio';
import { RadioGroup as BaseRadioGroup } from '@base-ui/react/radio-group';
import type { ReactNode } from 'react';

export interface RadioOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Names an option whose label is no text. */
  name?: string;
  title?: string;
}

interface RadioGroupProps<T extends string> {
  label: string;
  /** Null when none is chosen yet. */
  value: T | null;
  options: readonly RadioOption<T>[];
  onValueChange: (value: T) => void;
  className?: string;
  /** The look of an option. The chosen one has `data-checked`. */
  optionClassName: string;
}

/**
 * One of a few choices that are all visible. It is a single stop for Tab, where the arrow keys choose. A step to be
 * undone should therefore merge with the one before.
 */
export function RadioGroup<T extends string>({
  label,
  value,
  options,
  onValueChange,
  className,
  optionClassName,
}: RadioGroupProps<T>) {
  return (
    <BaseRadioGroup<T | null>
      aria-label={label}
      value={value}
      onValueChange={(next) => next !== null && onValueChange(next)}
      className={className}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          aria-label={option.name}
          title={option.title}
          nativeButton
          render={(props) => <button type="button" {...props} />}
          className={optionClassName}
        >
          {option.label}
        </Radio.Root>
      ))}
    </BaseRadioGroup>
  );
}
