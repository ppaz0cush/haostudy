import { describe, expect, it } from 'vitest';
import { describeValue, fieldsOf, type Details } from './fields';
import { findChanges } from './field-history';

type State = Parameters<typeof findChanges>[0][number];

const PRESENT: Details = {
  title: 'Redis',
  note: '',
  status: 'solid',
  confidence: 3,
  reviewCount: 1,
  topicIds: ['a', 'b'],
};

/** States are named by what was different in them. Their order is the one of the server: latest first. */
const states = (...found: ({ kind?: State['kind'] } & Details)[]): State[] =>
  found.map(({ kind = 'update', ...details }, index) => ({
    revision: 100 - index,
    kind,
    at: '2026-01-01T00:00:00.000Z',
    actor: 'Firefox',
    value: { ...PRESENT, ...details },
  }));

const listed = (
  found: readonly State[],
  present = PRESENT,
  collection: Parameters<typeof fieldsOf>[0] = 'questions',
) =>
  findChanges(found, present, fieldsOf(collection)).map(({ kind, fields, before }) => [
    kind,
    ...fields.map((field) => [field, before[field]]),
  ]);

describe('findChanges', () => {
  it('lists each value where it was replaced', () => {
    expect(
      listed(
        states(
          { title: 'Redis 7', status: 'learning' },
          { title: 'Redis 7', status: 'new' },
          { title: 'redis', status: 'new', topicIds: ['a'] },
        ),
      ),
    ).toEqual([
      ['update', ['title', 'Redis 7'], ['status', 'learning']],
      ['update', ['status', 'new']],
      ['update', ['title', 'redis'], ['topicIds', ['a']]],
    ]);
  });

  it('leaves out what only the app has changed, such as the modification date or a review', () => {
    expect(
      listed(states({ updatedAt: '2025-01-01T00:00:00.000Z' }, { confidence: 1, reviewCount: 0 })),
    ).toEqual([]);
    expect(listed(states({ confidence: 1 }))).toEqual([['update', ['confidence', 1]]]);
  });

  it('shows of an overruled edit only what is nowhere else', () => {
    // Another computer had set the title, based on a record that was still new.
    expect(
      listed(
        states(
          { kind: 'lost', title: 'My title', status: 'new' },
          { title: 'Their title' },
          {
            title: 'Their title',
            status: 'new',
          },
        ),
      ),
    ).toEqual([
      ['lost', ['title', 'My title']],
      ['update', ['title', 'Their title']],
      ['update', ['status', 'new']],
    ]);
  });

  it('leaves out a note that was only continued, and shows one of which something is missing', () => {
    const present = { ...PRESENT, note: 'Forgot the time to live, and eviction' };
    expect(
      listed(
        states(
          { note: 'Forgot the time to live' },
          { note: 'Forgot the live' },
          { note: 'Forgot the leader' },
          { note: 'Forgot' },
        ),
        present,
      ),
    ).toEqual([['update', ['note', 'Forgot the leader']]]);
  });

  it('shows references only of concepts, because questions do not have them in the app any more', () => {
    const references = [{ id: 'ref_1', title: 'Docs', url: 'https://redis.io/' }];
    const found = states({ references });
    const present = { ...PRESENT, references: [] };
    expect(listed(found, present, 'questions')).toEqual([]);
    expect(listed(found, present, 'concepts')).toEqual([['update', ['references', references]]]);
  });
});

describe('describeValue', () => {
  const names = {
    topics: new Map([['a', { name: 'Databases' }]]),
    concepts: new Map(),
  } as unknown as Parameters<typeof describeValue>[2];

  it('names what is still there and says what is not', () => {
    expect(describeValue('topicIds', PRESENT, names)).toBe('Databases, a deleted topic');
    expect(describeValue('status', PRESENT, names)).toBe('Solid');
    expect(describeValue('note', PRESENT, names)).toBe('');
  });
});
