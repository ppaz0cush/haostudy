import { create } from 'zustand';

/**
 * What nobody can hand over for saving yet, because a part of it is missing: an image that is being read for a drawing, or downloaded for a text. Going to another page of
 * the app does not disturb that. Whoever leaves the app itself would end it: going to another workspace waits for it (`whenFinished`), and the browser asks before the page is closed. Until then, not everything is saved.
 */
const unfinished = new Set<Promise<unknown>>();
const useCount = create<{ count: number }>()(() => ({ count: 0 }));
const publish = () => useCount.setState({ count: unfinished.size });
/** Nobody has to stay because of an image that never arrives. */
const LONGEST_WAIT = 10_000;

export function finishBeforeLeaving(work: Promise<unknown>): void {
  const forget = () => {
    unfinished.delete(work);
    publish();
  };
  unfinished.add(work);
  publish();
  work.then(forget, forget);
}

export const hasUnfinished = (): boolean => unfinished.size > 0;
export const useHasUnfinished = (): boolean => useCount(({ count }) => count > 0);

export async function whenFinished(): Promise<void> {
  if (unfinished.size === 0) return;
  const longest = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT));
  await Promise.race([Promise.allSettled(unfinished), longest]);
}
