import type { DocTableCell } from '../entities/document';

/** Values that an editor writes out although nobody has chosen them. */
const NEUTRAL: readonly unknown[] = [undefined, null, '', false, 1, 'default', 'left'];

const isNeutral = (value: unknown): boolean =>
  NEUTRAL.includes(value) || (Array.isArray(value) && value.every(isNeutral));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isCell = (value: unknown): value is DocTableCell =>
  isObject(value) && value.type === 'tableCell';

/**
 * Whether two blocks, or parts of them, mean the same. Editors complete what they load with
 * default properties, which must not count as a change made by the user.
 */
export function isSameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === undefined) return isNeutral(b);
  if (b === undefined) return isNeutral(a);
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isSameContent(item, b[index]));
  }
  // A cell without properties of its own may be stored as its content only.
  if (isCell(a) && Array.isArray(b)) return isSameContent(a, { type: 'tableCell', content: b });
  if (isCell(b) && Array.isArray(a)) return isSameContent({ type: 'tableCell', content: a }, b);
  if (!isObject(a) || !isObject(b) || Array.isArray(a) || Array.isArray(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((key) =>
    isSameContent(a[key], b[key]),
  );
}
