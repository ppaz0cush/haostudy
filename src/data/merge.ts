import {
  isContentTable,
  type StoredRecords,
  type TableName,
  type WorkspaceSnapshot,
} from '@/contract';
import {
  documentToPlainText,
  mergeBlocks,
  type Drawing,
  type Id,
  type Question,
  type RichDocument,
} from '@/domain';
import type { FoundChange, UnsavedChange } from './gateway/types';

type Row = StoredRecords[TableName];
type Fields = Record<string, unknown>;

/**
 * What is stored may be an earlier state of this very change, whose answer got lost. Then that is what the change
 * is based on. Taking it for the work of somebody else would double what is in both, bring back what the user has
 * deleted since, or delete again what the user has brought back.
 */
export const recognizeOwn = (
  change: UnsavedChange,
  { batch, value }: Pick<FoundChange, 'batch' | 'value'>,
): UnsavedChange =>
  batch !== null && change.sent?.includes(batch) ? { ...change, base: value ?? undefined } : change;

/**
 * What must be stored after a change that was made while the stored record may have changed, too.
 * Fields changed on one side only are taken from that side; when both changed a field, the later
 * change wins. Documents are merged block by block, and drawings keep both versions. Returns null when
 * the record is gone.
 */
export function resolveChange(change: UnsavedChange, stored: Row | undefined | null): Row | null {
  const { table, value, base } = change;
  if (!stored) {
    // It was created by this change, or deleted elsewhere. Deletions win, except over content.
    return value && (!base || isContentTable(table)) ? value : null;
  }
  // It is still what this change started from. Then the time must not decide: a clock that was set back would
  // bring back what the user has deleted.
  if (isSame(stored, base)) return value;
  const isNewer = change.at >= changedAt(stored);
  if (!value) return isNewer ? null : stored;
  if (table === 'documents') {
    return mergeDocuments(base as RichDocument | undefined, value, stored as RichDocument);
  }
  if (table === 'drawings') {
    return mergeDrawings(base as Drawing | undefined, value, stored as Drawing, isNewer);
  }
  if (!base) return isNewer ? value : stored;

  const before = base as Fields;
  const mine = value as unknown as Fields;
  const theirs = stored as unknown as Fields;
  const merged: Fields = { ...theirs };
  for (const key of Object.keys(mine)) {
    if (COMBINED.has(key)) {
      merged[key] = applyListChange(before[key] as Id[], mine[key] as Id[], theirs[key] as Id[]);
      continue;
    }
    const changedHere = !isSame(mine[key], before[key]);
    const changedThere = !isSame(theirs[key], before[key]);
    if (changedHere && (!changedThere || isNewer)) merged[key] = mine[key];
  }
  if (table === 'questions') {
    Object.assign(merged, mergeReviews(base as Question, value, stored as Question));
  }
  return isSame(merged, mine) ? value : (merged as unknown as Row);
}

/** Lists of which both changes are kept: a concept that was put on different pages in two places is on both of them. */
const COMBINED = new Set(['subpageIds']);

/** Does to `current` what has turned the list `before` into `after`, and leaves everything else in it alone. */
export const applyListChange = (
  before: readonly Id[],
  after: readonly Id[],
  current: readonly Id[],
): Id[] => [
  ...current.filter((id) => after.includes(id) || !before.includes(id)),
  ...after.filter((id) => !before.includes(id) && !current.includes(id)),
];

/** Kept up to date by the app itself. Nobody misses an earlier value. */
const BOOKKEEPING = new Set(['updatedAt', 'datesSetAt', 'reviewCount', 'lastReviewedAt', 'order']);

/**
 * Whether something that the user has written here is in neither version after merging. Then it is noted in the
 * history. Documents and drawings keep both versions, so nothing of them is ever overruled.
 */
export function losesEdit({ table, value, base }: UnsavedChange, resolved: Row | null): boolean {
  if (!value || isContentTable(table) || table === 'attachments') return false;
  if (!resolved) return true;
  const before = (base ?? {}) as Fields;
  const mine = value as unknown as Fields;
  const result = resolved as unknown as Fields;
  return Object.keys(mine).some(
    (key) =>
      !BOOKKEEPING.has(key) &&
      !COMBINED.has(key) &&
      !isSame(mine[key], before[key]) &&
      !isSame(mine[key], result[key]),
  );
}

/** What becomes of a change that meets the record as it is by now. */
interface Outcome {
  /** What must be stored. */
  value: Row | null;
  /** The version for the trash, if this is still a deletion and nobody has stored it. */
  last: Row | undefined;
  /** What the user has written here, if some of it is in neither. It goes into the history. */
  lost: UnsavedChange | undefined;
}

/**
 * Decides like `resolveChange`, and also about what the user had written right before deleting the record: it is part
 * of what goes into the trash, or of the record itself if the deletion does not happen after all.
 */
export function reconcile(change: UnsavedChange, stored: Row | undefined | null): Outcome {
  const value = resolveChange(change, stored);
  const written = change.value ? change : change.last && withValue(change, change.last as Row);
  if (!written) return { value, last: undefined, lost: undefined };
  const combined = change.value ? value : resolveChange(written, stored);
  const lost = losesEdit(written, combined) ? written : undefined;
  if (change.value || value) return { value: combined, last: undefined, lost };
  return { value, last: combined && !isSame(combined, stored) ? combined : undefined, lost };
}

const withValue = (change: UnsavedChange, value: Row): UnsavedChange =>
  ({ ...change, value, last: undefined }) as UnsavedChange;

/**
 * A snapshot as it would be if the changes had been saved before it was taken. Changes that do not
 * fit to a damaged record are passed to `onFailure` and left out; without it, they are an error.
 */
export function applyChanges(
  { collections, documents, drawings, attachments }: WorkspaceSnapshot,
  changes: readonly UnsavedChange[],
  onFailure?: (change: UnsavedChange) => void,
): WorkspaceSnapshot {
  const tables = new Map(
    Object.entries({ ...collections, documents, drawings, attachments }).map(([name, records]) => [
      name,
      new Map<string, Row>(records.map((record) => [record.id, record])),
    ]),
  );
  for (const change of changes) {
    const records = tables.get(change.table);
    try {
      const value = resolveChange(change, records?.get(change.id));
      if (value) records?.set(change.id, value);
      else records?.delete(change.id);
    } catch (error) {
      if (!onFailure) throw error;
      onFailure(change);
    }
  }
  const rowsOf = (name: string) => [...(tables.get(name)?.values() ?? [])];
  return {
    collections: Object.fromEntries(Object.keys(collections).map((name) => [name, rowsOf(name)])),
    documents: rowsOf('documents'),
    drawings: rowsOf('drawings'),
    attachments: rowsOf('attachments'),
  } as unknown as WorkspaceSnapshot;
}

/** When a record was really changed last, even if the user chose another date for it. */
function changedAt(record: Row): string {
  const updatedAt = 'updatedAt' in record ? record.updatedAt : '';
  const datesSetAt = ('datesSetAt' in record && record.datesSetAt) || '';
  return updatedAt > datesSetAt ? updatedAt : datesSetAt;
}

function mergeDocuments(
  base: RichDocument | undefined,
  mine: RichDocument,
  theirs: RichDocument,
): RichDocument {
  const blocks = mergeBlocks(base?.blocks ?? [], mine.blocks, theirs.blocks);
  if (isSame(blocks, mine.blocks)) return mine;
  return {
    ...theirs,
    blocks,
    plainText: documentToPlainText(blocks),
    updatedAt: mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt,
  };
}

/** Two versions of a drawing cannot be combined, so the older one is put aside for the user. */
function mergeDrawings(
  base: Drawing | undefined,
  mine: Drawing,
  theirs: Drawing,
  isNewer: boolean,
): Drawing {
  const includes = (list: readonly unknown[], item: unknown) =>
    list.some((other) => isSame(other, item));
  const changedHere = !isSame(mine.content, base?.content);
  const changedThere = !isSame(theirs.content, base?.content);
  const [winner, loser] =
    changedHere && (!changedThere || isNewer) ? [mine, theirs] : [theirs, mine];
  const before = base?.conflicts ?? [];
  // In the order of this side, because the user may be about to decide about the first one.
  const candidates = [
    ...mine.conflicts.filter((item) => !includes(before, item) || includes(theirs.conflicts, item)),
    ...theirs.conflicts.filter((item) => !includes(before, item)),
    ...(changedHere && changedThere ? [loser.content] : []),
  ];
  const conflicts = candidates.filter(
    (item, index) => !isSame(item, winner.content) && !includes(candidates.slice(0, index), item),
  );
  const key = fingerprint(winner.content);
  // A picture that was replaced is deleted, so the side that made a new one goes first.
  const sides = isSame(mine.preview, base?.preview) ? [theirs, mine] : [mine, theirs];
  const { preview } = sides.find((side) => side.preview?.contentKey === key) ?? theirs;
  const updatedAt = mine.updatedAt > theirs.updatedAt ? mine.updatedAt : theirs.updatedAt;
  const merged = { ...winner, preview, conflicts, updatedAt };
  return isSame(merged, mine) ? mine : merged;
}

/** Reviews made on both sides all count, and the latest one determines the confidence. */
function mergeReviews(base: Question, mine: Question, theirs: Question): Partial<Question> {
  if (mine.reviewCount === base.reviewCount || theirs.reviewCount === base.reviewCount) return {};
  const latest = (mine.lastReviewedAt ?? '') > (theirs.lastReviewedAt ?? '') ? mine : theirs;
  return {
    confidence: latest.confidence,
    lastReviewedAt: latest.lastReviewedAt,
    reviewCount: theirs.reviewCount + mine.reviewCount - base.reviewCount,
  };
}

/**
 * Identifies the content of a drawing. It is stored with every picture (`contentKey`), so another way to
 * compute it would make all pictures look outdated.
 */
export function fingerprint(record: object): string {
  const text = JSON.stringify(record);
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  return [text.length, a >>> 0, b >>> 0].map((part) => part.toString(36)).join('-');
}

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
