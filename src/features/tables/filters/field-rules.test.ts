import { expect, it } from 'vitest';
import { EMPTY_TABLE_FILTER, type TableFilter } from '@/domain';
import { rulesOfField, withFieldRules, type FieldRule } from './field-rules';

const FIELDS = ['topics', 'type', 'status', 'priority', 'result', 'field:fld_level', 'connectedTo'];
const ASKED: readonly FieldRule[] = [
  { operator: 'any', value: ['a', 'b'] },
  { operator: 'none', value: ['a'] },
  { operator: 'empty', value: [] },
  { operator: 'filled', value: [] },
];
const set = (filter: TableFilter, field: string, rules: readonly FieldRule[]): TableFilter => ({
  ...filter,
  ...withFieldRules(filter, field, rules),
});
const asked = (filter: TableFilter, field: string) =>
  rulesOfField(filter, field).map(({ operator, value }) => ({ operator, value }));

it.each(FIELDS)(
  'keeps every question about “%s”, one after the other, and says nothing else',
  (name) => {
    const others = FIELDS.filter((field) => field !== name);
    const before = others.reduce(
      (filter, field, index) => set(filter, field, [ASKED[index % ASKED.length]!]),
      EMPTY_TABLE_FILTER,
    );
    const saysOfOthers = (filter: TableFilter) => others.map((field) => asked(filter, field));
    let filter = before;
    for (const rule of [...ASKED, ...ASKED.toReversed()]) {
      filter = set(filter, name, [rule]);
      expect(asked(filter, name)).toEqual([rule]);
      expect(saysOfOthers(filter)).toEqual(saysOfOthers(before));
    }
    filter = set(filter, name, []);
    expect(asked(filter, name)).toEqual([]);
    expect(filter).toEqual(before);
  },
);

it('keeps “is” where table views from before and programs have it', () => {
  expect(set(EMPTY_TABLE_FILTER, 'status', [{ operator: 'any', value: ['new'] }])).toEqual({
    ...EMPTY_TABLE_FILTER,
    statuses: ['new'],
  });
});

it('shows both when a program has asked twice, and leaves nothing of it behind', () => {
  const filter: TableFilter = {
    ...EMPTY_TABLE_FILTER,
    priorities: ['high', 'low'],
    rules: [{ field: 'priority', operator: 'none', value: ['low'], muted: false }],
  };
  expect(asked(filter, 'priority')).toEqual([
    { operator: 'any', value: ['high', 'low'] },
    { operator: 'none', value: ['low'] },
  ]);
  expect(set(filter, 'priority', [])).toEqual(EMPTY_TABLE_FILTER);
});
