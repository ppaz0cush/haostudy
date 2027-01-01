import type { Rating, TablePracticeOrder } from '@/domain';

export const ORDER_LABELS: Readonly<Record<TablePracticeOrder | 'repeat', string>> = {
  random: 'Random',
  weak: 'Weak first',
  repeat: 'Once more',
};

/** When Random shows it again (`conceptsForPractice`). */
export const COMES_AGAIN: Readonly<Record<Rating, string>> = {
  no: 'again tomorrow',
  partly: 'again in 3 days',
  good: 'again in a week',
};
