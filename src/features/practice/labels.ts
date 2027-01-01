import { COMES_AGAIN_AFTER, type Rating, type TablePracticeOrder } from '@/domain';

export const ORDER_LABELS: Readonly<Record<TablePracticeOrder | 'repeat', string>> = {
  random: 'Random',
  weak: 'Weak first',
  repeat: 'Once more',
};

const inDays = (days: number): string => {
  if (days === 1) return 'tomorrow';
  return days === 7 ? 'in a week' : `in ${days} days`;
};
/** When Random shows it again. */
export const COMES_AGAIN: Readonly<Record<Rating, string>> = {
  no: `again ${inDays(COMES_AGAIN_AFTER.no)}`,
  partly: `again ${inDays(COMES_AGAIN_AFTER.partly)}`,
  good: `again ${inDays(COMES_AGAIN_AFTER.good)}`,
};
