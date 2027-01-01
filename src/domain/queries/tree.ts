import type { Id } from '../entities/common';
import { indexBy } from './indexes';

/** A topic or a folder, which can be in another one as deep as the user likes. */
interface Branch {
  id: Id;
  parentId: Id | null;
}
type Lookup<T extends Branch> = Pick<ReadonlyMap<Id, T>, 'get'>;

/*
 * Two computers can put two of them into each other at the same moment. Everything here ends then as well, and saving repairs it (`repairReferences`).
 */

/** What is above it, the nearest first. */
export function itemsAbove<T extends Branch>(branches: Lookup<T>, id: Id): T[] {
  const above: T[] = [];
  const seen = new Set([id]);
  for (let next = branches.get(id)?.parentId; next && !seen.has(next);) {
    seen.add(next);
    const branch = branches.get(next);
    if (!branch) break;
    above.push(branch);
    next = branch.parentId;
  }
  return above;
}

/** These, and everything below them. */
export function withAllBelow(branches: Iterable<Branch>, ids: Iterable<Id>): Set<Id> {
  const below = indexBy(branches, ({ parentId }) => (parentId ? [parentId] : []));
  const found = new Set(ids);
  // Goes on with what is added meanwhile.
  for (const id of found) for (const child of below.get(id) ?? []) found.add(child.id);
  return found;
}

/** Whether it can be put into the other one, which must not be in it. Null is the first level, where everything can be. */
export const canBeIn = <T extends Branch>(
  branches: Lookup<T>,
  id: Id,
  parentId: Id | null,
): boolean =>
  parentId === null ||
  (parentId !== id &&
    branches.get(parentId) !== undefined &&
    !itemsAbove(branches, parentId).some((branch) => branch.id === id));

/** What is directly in this one, in order. Whatever is in something that does not exist is on the first level, where it is found. */
export const itemsIn = <T extends Branch & { name: string; order: number }>(
  branches: ReadonlyMap<Id, T>,
  parentId: Id | null,
): T[] =>
  [...branches.values()]
    .filter((branch) => (branches.has(branch.parentId ?? '') ? branch.parentId : null) === parentId)
    .toSorted((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/** These topics without those that are above another one of them: a concept only has the nearest ones, because they say the rest. */
export function nearestTopics<T extends Branch>(topics: Lookup<T>, ids: readonly Id[]): Id[] {
  const above = new Set(ids.flatMap((id) => itemsAbove(topics, id).map((topic) => topic.id)));
  return ids.filter((id) => !above.has(id));
}

/** Those that are in each other, if this one is among them. None is the usual answer. */
export function circleWith<T extends Branch>(branches: Lookup<T>, id: Id): T[] {
  const branch = branches.get(id);
  const above = itemsAbove(branches, id);
  return branch && (branch.parentId === id || above.at(-1)?.parentId === id)
    ? [branch, ...above]
    : [];
}
