import { describe, expect, it } from 'vitest';
import { mergeWithStored } from './merge';
import type { UnsavedChange } from './persistence';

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
  mergeWithStored(change, stored as never) as { value: Record<string, unknown> | null } | null;

describe('merging an unsaved change with a stored version', () => {
  it('keeps changes to different fields from both sides', () => {
    const stored = { ...base, description: 'from other tab', updatedAt: LATE };
    expect(merge(local({ title: 'Redis 8' }), stored)?.value).toMatchObject({
      title: 'Redis 8',
      description: 'from other tab',
    });
  });

  it('lets the later change win when both edited the same field', () => {
    const stored = { ...base, title: 'Theirs', updatedAt: LATE };
    expect(merge(local({ title: 'Mine' }, EARLY), stored)?.value?.title).toBe('Theirs');
    const older = { ...base, title: 'Theirs', updatedAt: EARLY };
    expect(merge(local({ title: 'Mine' }, LATE), older)?.value?.title).toBe('Mine');
  });

  it('does not resurrect a record that was deleted elsewhere', () => {
    expect(merge(local({ title: 'Mine' }), undefined)).toBeNull();
  });

  it('keeps a record that was only created locally', () => {
    expect(merge(local({ title: 'New' }, EARLY, null), undefined)?.value?.title).toBe('New');
  });

  it('does not delete something that was edited after the deletion', () => {
    const deletion = { table: 'concepts', id: '1', value: null, base, at: EARLY } as UnsavedChange;
    expect(merge(deletion, { ...base, updatedAt: LATE })).toBeNull();
    expect(merge(deletion, base)).toEqual({ value: null });
  });
});
