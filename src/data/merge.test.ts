import { describe, expect, it } from 'vitest';
import { markdownToBlocks, type RichDocument } from '@/domain';
import type { UnsavedChange } from './gateway/types';
import { fingerprint, resolveChange } from './merge';

const EARLY = '2026-01-01T10:00:00.000Z';
const LATE = '2026-01-01T12:00:00.000Z';
const base = { id: '1', title: 'Redis', description: 'old', updatedAt: '2026-01-01T00:00:00.000Z' };
const local = (patch: object, at = EARLY, from: object | null = base) =>
  ({
    table: 'concepts',
    id: '1',
    value: { ...base, ...patch, updatedAt: at },
    base: from ?? undefined,
    at,
  }) as unknown as UnsavedChange;
const merge = (change: UnsavedChange, stored: object | undefined) =>
  resolveChange(change, stored as never) as Record<string, unknown> | null;

describe('merging an unsaved change with a stored version', () => {
  it('keeps changes to different fields from both sides', () => {
    const stored = { ...base, description: 'from other tab', updatedAt: LATE };
    expect(merge(local({ title: 'Redis 8' }), stored)).toMatchObject({
      title: 'Redis 8',
      description: 'from other tab',
    });
  });

  it('lets the later change win when both edited the same field', () => {
    const stored = { ...base, title: 'Theirs', updatedAt: LATE };
    expect(merge(local({ title: 'Mine' }, EARLY), stored)?.title).toBe('Theirs');
    const older = { ...base, title: 'Theirs', updatedAt: EARLY };
    expect(merge(local({ title: 'Mine' }, LATE), older)?.title).toBe('Mine');
  });

  it('does not resurrect a record that was deleted elsewhere', () => {
    expect(merge(local({ title: 'Mine' }), undefined)).toBeNull();
  });

  it('keeps a record that was only created locally', () => {
    expect(merge(local({ title: 'New' }, EARLY, null), undefined)?.title).toBe('New');
  });

  it('does not delete something that was edited after the deletion', () => {
    const deletion = { table: 'concepts', id: '1', value: null, base, at: EARLY } as UnsavedChange;
    const edited = { ...base, updatedAt: LATE };
    expect(merge(deletion, edited)).toBe(edited);
    expect(merge(deletion, base)).toBeNull();
  });

  it('deletes what nobody else has changed, even when the clock was set back since', () => {
    const stored = { ...base, title: 'Redis 8', updatedAt: LATE };
    const deletion = { table: 'concepts', id: '1', value: null, at: EARLY };
    expect(merge({ ...deletion, base: stored } as unknown as UnsavedChange, stored)).toBeNull();
    // This tab has saved the last edit, but closed before it learned about that.
    const recovered = { ...deletion, base, sent: [fingerprint(stored)] };
    expect(merge(recovered as unknown as UnsavedChange, stored)).toBeNull();
  });

  it('goes by when the dates were set by hand, not by the date that was chosen', () => {
    const stored = {
      ...base,
      title: 'Newer',
      updatedAt: '2020-05-05T00:00:00.000Z',
      datesSetAt: LATE,
    };
    const deletion = { table: 'concepts', id: '1', value: null, base, at: EARLY } as UnsavedChange;
    expect(merge(local({ title: 'Older' }, EARLY), stored)?.title).toBe('Newer');
    expect(merge(deletion, stored)).toBe(stored);
    expect(merge(local({ description: 'Mine' }, EARLY), stored)).toMatchObject({
      description: 'Mine',
      updatedAt: stored.updatedAt,
    });
  });

  it('counts reviews from both sides and trusts the latest one', () => {
    // Reviews are not edits, so `updatedAt` says nothing about their order.
    const question = { ...base, confidence: 3, reviewCount: 2, lastReviewedAt: '2026-01-01' };
    const change = {
      table: 'questions',
      id: '1',
      base: question,
      value: { ...question, confidence: 1, reviewCount: 3, lastReviewedAt: EARLY },
      at: LATE,
    } as unknown as UnsavedChange;
    const stored = { ...question, confidence: 5, reviewCount: 3, lastReviewedAt: LATE };
    expect(merge(change, stored)).toMatchObject({
      confidence: 5,
      reviewCount: 4,
      lastReviewedAt: LATE,
    });
  });
});

describe('merging documents', () => {
  const document = (markdown: string, updatedAt = EARLY) =>
    ({ id: 'doc_1', blocks: markdownToBlocks(markdown), updatedAt }) as RichDocument;
  const change = (value: RichDocument, extra: Partial<UnsavedChange> = {}) =>
    ({ table: 'documents', id: 'doc_1', value, at: value.updatedAt, ...extra }) as UnsavedChange;

  it('keeps the text from both sides', () => {
    const merged = resolveChange(
      change(document('Mine\n\nSecond'), { base: document('First\n\nSecond') }),
      document('First\n\nTheirs', LATE),
    ) as RichDocument;
    expect(merged.plainText).toBe('Mine\nTheirs');
    expect(merged.updatedAt).toBe(LATE);
  });

  it('does not take an earlier state of the same change for a conflict', () => {
    // The page was closed while the first version was being saved.
    const newest = document('Hello world', LATE);
    const stored = document('Hello', EARLY);
    const sent = [fingerprint(stored)];
    expect(resolveChange(change(newest, { sent }), stored)).toBe(newest);
    // The same time does not mean the same content.
    const combined = document('Hello\n\nFrom another tab', EARLY);
    const merged = resolveChange(change(newest, { sent }), combined) as RichDocument;
    expect(merged.plainText).toContain('From another tab');
  });

  it('never drops text because the document is missing', () => {
    const mine = document('Mine');
    expect(resolveChange(change(mine, { base: document('Old') }), undefined)).toBe(mine);
  });
});
