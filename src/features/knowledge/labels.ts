import type { ConceptStatus, Priority } from '@/domain';
import type { Choice } from '@/shared/ui/Property';

/** Order is also the sort order: what needs attention comes first. */
export const STATUS_CHOICES: readonly Choice<ConceptStatus>[] = [
  { value: 'not-started', label: 'Not started', tone: 'gray' },
  { value: 'needs-review', label: 'Needs review', tone: 'orange' },
  { value: 'learning', label: 'Learning', tone: 'blue' },
  { value: 'solid', label: 'Solid', tone: 'green' },
];

export const PRIORITY_CHOICES: readonly Choice<Priority>[] = [
  { value: 'high', label: 'High', tone: 'red' },
  { value: 'medium', label: 'Medium', tone: 'amber' },
  { value: 'low', label: 'Low', tone: 'gray' },
];

export const choiceOf = <T>(choices: readonly Choice<T>[], value: T): Choice<T> =>
  choices.find((choice) => choice.value === value) ?? choices[0]!;

/** The chosen values in words, e.g. for a filter button. */
export const choiceLabels = <T>(choices: readonly Choice<T>[], values: readonly T[]): string =>
  choices
    .filter(({ value }) => values.includes(value))
    .map(({ label }) => label)
    .join(', ');

export const choiceRank = <T>(choices: readonly Choice<T>[], value: T): number =>
  choices.findIndex((choice) => choice.value === value);
