/** An element as the library has it, which changes it in place, and gives it another version each time. */
type Changing = object;

/**
 * Copies the elements of a drawing for saving, but only those that have changed since the last time. All others are the same objects as
 * before, so that comparing two states of a large drawing takes no time either. Copying everything stopped the canvas for several
 * frames, every two seconds while somebody was drawing.
 */
export function createCopies<T extends Changing, Copy extends object>(
  copyAll: (elements: readonly T[]) => readonly Copy[],
): (elements: readonly T[]) => Copy[] {
  const known = new WeakMap<T, { as: T; copy: Copy }>();
  return (elements) => {
    const changed = elements.filter((element) => !isSameInside(element, known.get(element)?.as));
    const copies = copyAll(changed);
    changed.forEach((element, index) =>
      known.set(element, { as: { ...element }, copy: copies[index]! }),
    );
    return elements.map((element) => known.get(element)!.copy);
  };
}

/** Whether each property is the very same. What has changed deeper inside comes with another version. */
function isSameInside<T extends Changing>(element: T, before: T | undefined): boolean {
  if (!before) return false;
  const names = Object.keys(element) as (keyof T)[];
  return (
    names.length === Object.keys(before).length &&
    names.every((name) => element[name] === before[name])
  );
}
