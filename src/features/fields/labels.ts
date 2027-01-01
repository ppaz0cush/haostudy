import type { Priority, ResultFilterValue, Status } from '@/domain';
import type { Choice } from '@/shared/ui/choices';

/** Order is also the sort order: what needs attention comes first. */
export const STATUS_CHOICES: readonly Choice<Status>[] = [
  { value: 'new', label: 'New', tone: 'gray' },
  { value: 'editing', label: 'Editing', tone: 'amber' },
  { value: 'learning', label: 'Learning', tone: 'blue' },
  { value: 'solid', label: 'Solid', tone: 'green' },
];

export const PRIORITY_CHOICES: readonly Choice<Priority>[] = [
  { value: 'high', label: 'High', tone: 'red' },
  { value: 'medium', label: 'Medium', tone: 'amber' },
  { value: 'low', label: 'Low', tone: 'gray' },
];

/** How well he knew it. The last one is what a filter asks for, and nothing that he can choose. */
export const RESULT_CHOICES: readonly Choice<ResultFilterValue>[] = [
  { value: 'no', label: 'No', tone: 'red' },
  { value: 'partly', label: 'Partly', tone: 'amber' },
  { value: 'good', label: 'Good', tone: 'green' },
  { value: 'never', label: 'Not practiced', tone: 'gray' },
];
