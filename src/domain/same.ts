type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

/**
 * Whether two values would be the same after storing them. The order of keys has no meaning: the server puts
 * records together from its tables, in an order of its own. A key without a value is as good as none.
 */
export function isSame(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      a.length === b.length && a.every((item, index) => isSame(item ?? null, b[index] ?? null))
    );
  }
  const present = (record: Fields) =>
    Object.keys(record).filter((key) => record[key] !== undefined);
  const keys = present(a);
  return keys.length === present(b).length && keys.every((key) => isSame(a[key], b[key]));
}
