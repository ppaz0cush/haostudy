import { expect, it } from 'vitest';
import { lastChangeIn } from './content-summary';

it('finds the last change in everything that the user works on', () => {
  expect(
    lastChangeIn({
      concepts: [{ updatedAt: '2026-01-02' }, { updatedAt: '2026-03-01' }, {}],
      questionReviews: [{ reviewedAt: '2026-04-01' }],
      relationshipTypes: [{ updatedAt: '2026-12-01' }],
    }),
  ).toBe('2026-04-01');
  // An empty workspace is not newer than years of notes, although it was created today.
  expect(
    lastChangeIn({ concepts: [], relationshipTypes: [{ updatedAt: '2026-12-01' }] }),
  ).toBeNull();
});
