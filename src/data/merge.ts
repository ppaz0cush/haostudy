import type { StoredRecords, TableName } from './gateway/types';
import type { UnsavedChange } from './persistence';

type Row = StoredRecords[TableName];
type Fields = Record<string, unknown>;

/**
 * Combines an unsaved local change with a version of the same record that was stored in the
 * meantime. Fields changed only on one side are kept from that side. When both changed a field,
 * the later change wins. Returns null when the local change should be dropped.
 */
export function mergeWithStored(
  local: UnsavedChange,
  stored: Row | undefined | null,
): { value: Row | null } | null {
  const storedAt = stored && 'updatedAt' in stored ? stored.updatedAt : '';
  const isNewer = local.at >= storedAt;
  if (!local.value) return stored && isNewer ? { value: null } : null;
  if (!stored) {
    // A missing record was either created by this change, or deleted elsewhere and stays deleted.
    return local.base ? null : { value: local.value };
  }
  if (!local.base) return isNewer ? { value: local.value } : null;

  const base = local.base as Fields;
  const mine = local.value as unknown as Fields;
  const theirs = stored as unknown as Fields;
  const merged: Fields = { ...theirs };
  for (const key of Object.keys(mine)) {
    const changedHere = !isSame(mine[key], base[key]);
    const changedThere = !isSame(theirs[key], base[key]);
    if (changedHere && (!changedThere || isNewer)) merged[key] = mine[key];
  }
  return { value: merged as unknown as Row };
}

const isSame = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);
