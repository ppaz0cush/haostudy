import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Slider as BaseSlider } from '@base-ui/react/slider';
import { Switch as BaseSwitch } from '@base-ui/react/switch';
import { Check, Minus, Plus } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '../lib/cn';
import { IconButton } from './Button';
import { RadioGroup } from './RadioGroup';

interface CheckboxProps {
  /** For a visible label next to it. */
  id?: string;
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  onCheckedChange: (checked: boolean, event: Event) => void;
  className?: string;
}

export function Checkbox({ label, onCheckedChange, className, ...props }: CheckboxProps) {
  return (
    <BaseCheckbox.Root
      aria-label={label}
      onCheckedChange={(checked, details) => onCheckedChange(checked, details.event)}
      className={cn(
        'flex size-3.5 shrink-0 items-center justify-center rounded-sm border border-line-strong data-checked:border-transparent data-checked:bg-accent-solid data-indeterminate:border-transparent data-indeterminate:bg-accent-solid',
        className,
      )}
      {...props}
    >
      <BaseCheckbox.Indicator className="text-white">
        {props.indeterminate ? (
          <Minus size={10} strokeWidth={3} />
        ) : (
          <Check size={10} strokeWidth={3.5} />
        )}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}

interface SwitchProps {
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function Switch({ label, checked, onCheckedChange }: SwitchProps) {
  return (
    <BaseSwitch.Root
      aria-label={label}
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(next)}
      className="flex h-4.5 w-8 shrink-0 items-center rounded-full bg-active p-0.5 transition-colors data-checked:bg-accent-solid"
    >
      <BaseSwitch.Thumb className="size-3.5 rounded-full bg-white shadow-sm transition-transform data-checked:translate-x-3.5" />
    </BaseSwitch.Root>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onValueChange: (value: number) => void;
}

export function Slider({ label, value, onValueChange, ...range }: SliderProps) {
  return (
    <BaseSlider.Root
      value={value}
      onValueChange={(next) => onValueChange(Array.isArray(next) ? (next[0] ?? value) : next)}
      className="w-32"
      {...range}
    >
      <BaseSlider.Control className="flex h-5 items-center">
        <BaseSlider.Track className="h-1 w-full rounded-full bg-active">
          <BaseSlider.Indicator className="rounded-full bg-accent" />
          <BaseSlider.Thumb
            aria-label={label}
            className="size-3.5 rounded-full border-2 border-accent bg-bg outline-offset-2"
          />
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}

interface StepperProps {
  label: string;
  value: number;
  min: number;
  max: number;
  format: (value: number) => string;
  onValueChange: (value: number) => void;
}

/** Changes a small number one step at a time. */
export function Stepper({ label, value, min, max, format, onValueChange }: StepperProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex shrink-0 items-center rounded-md border border-line"
    >
      <IconButton
        icon={Minus}
        size="sm"
        label={`Fewer: ${label}`}
        disabled={value <= min}
        onClick={() => onValueChange(value - 1)}
      />
      <span className="min-w-12 text-center text-xs whitespace-nowrap text-fg-muted">
        {format(value)}
      </span>
      <IconButton
        icon={Plus}
        size="sm"
        label={`More: ${label}`}
        disabled={value >= max}
        onClick={() => onValueChange(value + 1)}
      />
    </div>
  );
}

type SegmentedProps<T extends string> = Pick<
  ComponentProps<typeof RadioGroup<T>>,
  'label' | 'value' | 'options' | 'onValueChange'
>;

/** A small set of mutually exclusive choices that are all visible. */
export function Segmented<T extends string>(props: SegmentedProps<T>) {
  return (
    <RadioGroup
      {...props}
      className="inline-flex rounded-md bg-active p-0.5"
      optionClassName="flex h-6 flex-1 items-center justify-center gap-1.5 rounded-sm px-2 text-xs font-medium whitespace-nowrap text-fg-muted hover:text-fg data-checked:bg-raised data-checked:text-fg data-checked:shadow-sm data-checked:ring-1 data-checked:ring-line-strong"
    />
  );
}
