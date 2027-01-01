import { expect, it } from 'vitest';
import { linkFieldsOf } from '../references';
import { COLLECTION_NAMES } from '../transaction';
import { nextPortion } from './portions';

const noted = (table: string, isCreated: boolean) => ({
  table,
  id: table,
  isCreated,
  isDeleted: !isCreated,
  conceptId: table === 'practiceResults' ? 'concepts' : null,
  cost: 1,
});
const tablesOf = (portion: { table: string }[]) => portion.map(({ table }) => table);

it('whatever refers to something returns together with it or later, also when it is of a new kind', () => {
  for (const collection of COLLECTION_NAMES) {
    for (const [field, target] of linkFieldsOf(collection)) {
      const { portion } = nextPortion([noted(collection, false), noted(target, false)], 1);
      expect(tablesOf(portion), `${collection}.${field}`).toContain(target);
    }
  }
});

it('what was created goes together with what it needs or before it, also when it is of a new kind', () => {
  for (const collection of COLLECTION_NAMES) {
    for (const [field, target] of linkFieldsOf(collection)) {
      const { portion } = nextPortion([noted(target, true), noted(collection, true)], 1);
      expect(tablesOf(portion), `${collection}.${field}`).toContain(collection);
    }
  }
});

it('a large job goes in small portions', () => {
  const concepts = Array.from({ length: 100 }, (_, index) => ({
    ...noted('concepts', true),
    id: `cpt_${index}`,
  }));
  const others = [noted('topics', true), noted('folders', true)];
  let [left, count] = [[...concepts, ...others], 0];
  while (left.length > 0) {
    const next = nextPortion(left, 10);
    expect(next.portion.length).toBeLessThanOrEqual(10);
    [left, count] = [next.left, count + 1];
  }
  expect(count).toBe(11);
});
