import { CONFIDENCE_LEVELS, confidenceLabel, type Confidence, type Difficulty } from '@/domain';
import type { Choice } from '@/shared/ui/Property';

/** Order is also the sort order. */
export const DIFFICULTY_CHOICES: readonly Choice<Difficulty>[] = [
  { value: 'easy', label: 'Easy', tone: 'green' },
  { value: 'medium', label: 'Medium', tone: 'amber' },
  { value: 'hard', label: 'Hard', tone: 'red' },
];

const CONFIDENCE_TONES = { 1: 'red', 2: 'orange', 3: 'amber', 4: 'teal', 5: 'green' } as const;

export const CONFIDENCE_CHOICES: readonly Choice<Confidence>[] = CONFIDENCE_LEVELS.map((value) => ({
  value,
  label: confidenceLabel(value),
  tone: CONFIDENCE_TONES[value],
}));

/** For filters and groups, where questions without a rating are a value of their own. */
export const RATING_CHOICES: readonly Choice<Confidence | 0>[] = [
  { value: 0, label: confidenceLabel(null), tone: 'gray' },
  ...CONFIDENCE_CHOICES,
];
