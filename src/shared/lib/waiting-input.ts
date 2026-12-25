import { create } from 'zustand';

/**
 * What was typed a moment ago and is not handed over for saving yet. Only the field itself knows about it, so whoever
 * says that everything is saved has to ask here as well.
 */
const waiting = new Map<object, () => void>();
const useCount = create<{ count: number }>()(() => ({ count: 0 }));
const publish = () => useCount.setState({ count: waiting.size });

export const hasWaitingInput = (): boolean => waiting.size > 0;
export const useHasWaitingInput = (): boolean => useCount(({ count }) => count > 0);

export function addWaitingInput(field: object, handOver: () => void): void {
  waiting.set(field, handOver);
  publish();
}

export function removeWaitingInput(field: object): void {
  if (waiting.delete(field)) publish();
}

/** Does not wait for a pause any longer. */
export function handOverInput(): void {
  for (const handOver of waiting.values()) handOver();
}
