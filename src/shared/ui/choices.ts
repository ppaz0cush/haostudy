import type { ColorName } from '@/domain';
import type { GroupKey } from './data-table/table-model';
import type { MenuItem } from './menu-types';
import { openMenu } from './overlays';

/** One of a few fixed values, such as a status. The order in which they are listed is also the sort order. */
export interface Choice<T> {
  value: T;
  label: string;
  tone?: ColorName;
}

export type Choices<T> = readonly Choice<T>[];

export const choiceOf = <T>(choices: Choices<T>, value: T): Choice<T> =>
  choices.find((choice) => choice.value === value) ?? choices[0]!;

const rankOf = <T>(choices: Choices<T>, value: T): number =>
  choices.findIndex((choice) => choice.value === value);

/** For sorting a column. */
export const compareChoices = <T>(choices: Choices<T>, a: T, b: T): number =>
  rankOf(choices, a) - rankOf(choices, b);

/** For grouping a table. */
export function choiceGroup<T>(choices: Choices<T>, value: T): GroupKey {
  const { label, tone } = choiceOf(choices, value);
  return { key: String(value), label, tone, order: rankOf(choices, value) };
}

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

export const openChoices = <T>(
  anchor: HTMLElement,
  choices: Choices<T>,
  current: T | undefined,
  onSelect: (value: T) => void,
): void => openMenu(anchor, choiceEntries(choices, current, onSelect));
