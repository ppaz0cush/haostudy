import { expect, it } from 'vitest';
import { linkFieldsOf } from '../references';
import { COLLECTION_NAMES } from '../transaction';
import { nextPortion } from './portions';

it('whatever refers to something returns together with it or later, also when it is of a new kind', () => {
  const deleted = (table: string) => ({
    table,
    id: table,
    isCreated: false,
    isDeleted: true,
    questionId: ['questionReviews', 'attempts'].includes(table) ? 'qst_1' : null,
    cost: 1,
  });
  for (const collection of COLLECTION_NAMES) {
    // A topic returns first, and gets its fundamental concepts back when they are there.
    if (collection === 'topics') continue;
    for (const [field, target] of linkFieldsOf(collection)) {
      const { portion } = nextPortion([deleted(collection), deleted(target)], 1);
      expect(
        portion.map(({ table }) => table),
        `${collection}.${field}`,
      ).toContain(target);
    }
  }
});
