import { documentToPlainText, mergeBlocks, type Question, type RichDocument } from '@/domain';
import type { StoredRecords, TableName, UnsavedChange } from './gateway/types';

type Row = StoredRecords[TableName];
type Fields = Record<string, unknown>;

/**
 * What must be stored after a change that was made while the stored record may have changed, too.
 * Fields changed on one side only are taken from that side; when both changed a field, the later
 * change wins. Documents are merged block by block. Returns null when the record is gone.
 */
export function resolveChange(change: UnsavedChange, stored: Row | undefined | null): Row | null {
  const { table, value, base } = change;
  if (!stored) {
    // It was created by this change, or deleted elsewhere. Deletions win, except over text.
    return value && (!base || table === 'documents') ? value : null;
  }
  const storedAt = 'updatedAt' in stored ? stored.updatedAt : '';
  const isNewer = change.at >= storedAt;
  if (!value) return isNewer ? null : stored;
  // The stored version is an earlier state of this very change.
  if (change.supersedes?.includes(storedAt)) return value;
  if (table === 'documents') {
    return mergeDocuments(base as RichDocument | undefined, value, stored as RichDocument);
  }
  if (!base) return isNewer ? value : stored;

  const before = base as Fields;
  const mine = value as unknown as Fields;
  const theirs = stored as unknown as Fields;
  const merged: Fields = { ...theirs };
  for (const key of Object.keys(mine)) {
    const changedHere = !isSame(mine[key], before[key]);
    const changedThere = !isSame(theirs[key], before[key]);
    if (changedHere && (!changedThere || isNewer)) merged[key] = mine[key];
  }
  if (table === 'questions') {
    Object.assign(merged, mergeReviews(base as Question, value, stored as Question));
  }
  return isSame(merged, mine) ? value : (merged as unknown as Row);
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

export const isSame = (a: unknown, b: unknown): boolean =>
  a === b || JSON.stringify(a) === JSON.stringify(b);
