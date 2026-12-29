/**
 * What nobody can hand over for saving yet, because a part of it is missing: an image that is being read for a drawing, or downloaded for a text. Going to another page of
 * the app does not disturb that. Whoever leaves the app itself would end it, and waits for it before (`whenFinished`).
 */
const unfinished = new Set<Promise<unknown>>();
/** Nobody has to stay because of an image that never arrives. */
const LONGEST_WAIT = 10_000;

export function finishBeforeLeaving(work: Promise<unknown>): void {
  const forget = () => void unfinished.delete(work);
  unfinished.add(work);
  work.then(forget, forget);
}

export async function whenFinished(): Promise<void> {
  if (unfinished.size === 0) return;
  const longest = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT));
  await Promise.race([Promise.allSettled(unfinished), longest]);
}
