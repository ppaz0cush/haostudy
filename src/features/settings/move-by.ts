import type { Id } from '@/domain';

/** The same list with one item moved up (negative) or down. */
export function moveBy(ids: readonly Id[], id: Id, by: number): Id[] {
  const next = ids.filter((other) => other !== id);
  next.splice(ids.indexOf(id) + by, 0, id);
  return next;
}
