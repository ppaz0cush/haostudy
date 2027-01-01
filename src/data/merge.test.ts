import { describe, expect, it } from 'vitest';
import { isSame, markdownToBlocks, type RichDocument } from '@/domain';
import type { UnsavedChange } from './gateway/types';
import { losesEdit, recognizeOwn, resolveChange } from './merge';

const EARLY = '2026-01-01T10:00:00.000Z';
const LATE = '2026-01-01T12:00:00.000Z';
const base = {
  id: '1',
  title: 'Redis',
  otherNames: [],
  description: 'old',
  updatedAt: '2026-01-01T00:00:00.000Z',
};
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
    const recovered = { ...deletion, base, sent: ['batch_1'] } as unknown as UnsavedChange;
    expect(merge(recovered, stored)).toBe(stored);
    const own = recognizeOwn(recovered, { batch: 'batch_1', value: stored as never });
    expect(merge(own, stored)).toBeNull();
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

  it('counts results from both sides and trusts the latest one', () => {
    // Practicing is no edit, so `updatedAt` says nothing about the order.
    const concept = { ...base, lastResult: 'partly', practiceCount: 2, practicedAt: '2026-01-01' };
    const change = {
      table: 'concepts',
      id: '1',
      base: concept,
      value: { ...concept, lastResult: 'no', practiceCount: 3, practicedAt: EARLY },
      at: LATE,
    } as unknown as UnsavedChange;
    const stored = { ...concept, lastResult: 'good', practiceCount: 3, practicedAt: LATE };
    expect(merge(change, stored)).toMatchObject({
      lastResult: 'good',
      practiceCount: 4,
      practicedAt: LATE,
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
    const start = document('Hell', '2026-01-01T09:00:00.000Z');
    const stored = document('Hello', EARLY);
    const newest = change(document('Hello world', LATE), { base: start, sent: ['batch_1'] });
    const merged = (batch: string) =>
      resolveChange(recognizeOwn(newest, { batch, value: stored }), stored) as RichDocument;
    expect(merged('batch_1')).toBe(newest.value);
    // Somebody else has written it.
    expect(merged('batch_2').plainText).toBe('Hello world\nHello');
  });

  it('never drops text because the document is missing', () => {
    const mine = document('Mine');
    expect(resolveChange(change(mine, { base: document('Old') }), undefined)).toBe(mine);
  });
});

describe('an edit that is overruled', () => {
  const stored = { ...base, title: 'Theirs', updatedAt: LATE };
  const resolve = (change: UnsavedChange, found: object | null) =>
    losesEdit(change, resolveChange(change, found as never));

  it('is noticed when it is in neither version afterwards', () => {
    expect(resolve(local({ title: 'Mine' }), stored)).toBe(true);
    expect(resolve(local({ title: 'Mine' }), null)).toBe(true);
    expect(resolve(local({ title: 'Theirs' }), stored)).toBe(false);
    expect(resolve(local({ description: 'Mine' }), stored)).toBe(false);
    // Nobody misses a date or a position that the app has set.
    expect(resolve(local({ order: 3 }), { ...stored, order: 5 })).toBe(false);
  });
});

describe('comparing records', () => {
  it('ignores the order of keys and keys without a value, as storing does', () => {
    expect(isSame({ a: 1, b: [{ c: 2 }] }, { b: [{ c: 2 }], a: 1, d: undefined })).toBe(true);
    // The editor gives the columns of a table widths of "undefined", which JSON cannot write in a list.
    expect(isSame({ widths: [undefined, 80] }, { widths: [null, 80] })).toBe(true);
    expect(isSame({ a: 1 }, { a: 1, b: null })).toBe(false);
    expect(isSame([1, 2], [2, 1])).toBe(false);
    expect(isSame({}, [])).toBe(false);
    expect(isSame(null, {})).toBe(false);
  });
});
