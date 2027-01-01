import type { DocTableCell } from '../entities/document';
import { DEFAULT_CALLOUT } from './callouts';

/** Values that an editor writes out although nobody has chosen them. */
const NEUTRAL: readonly unknown[] = [undefined, null, '', false, 'default', 'left'];
/** Properties that are 1 unless somebody has chosen something else. */
const ONE_BY_DEFAULT: readonly unknown[] = ['level', 'start', 'colspan', 'rowspan', 'width'];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isNeutral = (value: unknown, key?: string): boolean =>
  NEUTRAL.includes(value) ||
  (value === 1 && ONE_BY_DEFAULT.includes(key)) ||
  (value === DEFAULT_CALLOUT && key === 'kind') ||
  (isObject(value) && Object.entries(value).every(([name, item]) => isNeutral(item, name)));

const isCell = (value: unknown): value is DocTableCell =>
  isObject(value) && value.type === 'tableCell';

/**
 * Whether two blocks, or parts of them, mean the same. Editors complete what they load with
 * default properties, which must not count as a change made by the user.
 */
export function isSameContent(a: unknown, b: unknown, key?: string): boolean {
  if (a === b) return true;
  if (a === undefined) return isNeutral(b, key);
  if (b === undefined) return isNeutral(a, key);
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isSameContent(item, b[index]));
  }
  // A cell without properties of its own may be stored as its content only.
  if (isCell(a) && Array.isArray(b)) return isSameContent(a, { type: 'tableCell', content: b });
  if (isCell(b) && Array.isArray(a)) return isSameContent({ type: 'tableCell', content: a }, b);
  if (!isObject(a) || !isObject(b) || Array.isArray(a) || Array.isArray(b)) return false;
  // Long texts have thousands of these, so nothing is collected first.
  return (
    Object.keys(a).every((name) => isSameContent(a[name], b[name], name)) &&
    Object.keys(b).every((name) => Object.hasOwn(a, name) || isNeutral(b[name], name))
  );
}
