import { create } from 'zustand';
import type { Id, TablePracticeOrder } from '@/domain';
import { goTo, routes } from '@/navigation';

interface RunningPractice {
  title: string;
  conceptIds: readonly Id[];
  order: TablePracticeOrder;
}

export const usePractice = create<{ running: RunningPractice | null }>()(() => ({ running: null }));

/**
 * Practices these concepts one at a time, and goes to the page for it. `title` is what the user reads above them, usually the name of the table view. All of them are taken in
 * the order that `order` says, whatever their type is; only `random` leaves out what was just practiced. Another practice that was going on is over, and nothing of it is
 * lost, because every rating is stored at once. Without any concept, nothing happens.
 */
export function startPractice(
  title: string,
  conceptIds: readonly Id[],
  order: TablePracticeOrder,
): void {
  if (conceptIds.length === 0) return;
  usePractice.setState({ running: { title, conceptIds, order } });
  goTo(routes.practice);
}
