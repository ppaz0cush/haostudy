import type { ColorName } from '@/domain';
import type { MenuItem } from './menu-types';

/** One of a few fixed values, such as a status. The order in which they are listed is also the sort order. */
export interface Choice<T> {
  value: T;
  label: string;
  tone?: ColorName;
}

export type Choices<T> = readonly Choice<T>[];

export const choiceOf = <T>(choices: Choices<T>, value: T): Choice<T> =>
  choices.find((choice) => choice.value === value) ?? choices[0]!;

/** The entries of a menu that sets the value. */
export const choiceEntries = <T>(
  choices: Choices<T>,
  current: T | undefined,
  onSelect: (value: T) => void,
): MenuItem[] =>
  choices.map(({ value, ...choice }) => ({
    ...choice,
    checked: value === current,
    onSelect: () => onSelect(value),
  }));
