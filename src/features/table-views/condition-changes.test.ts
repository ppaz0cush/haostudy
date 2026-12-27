import { expect, it } from 'vitest';
import { NO_CONDITIONS, type Conditions, type Rule } from '@/domain';
import { addRule, changeRule, ruleAt } from './condition-changes';

const rule = (field: string): Rule => ({ field, operator: 'any', value: [], muted: false });
const conditions: Conditions = {
  combinator: 'or',
  rules: [rule('topics'), { combinator: 'and', rules: [rule('status'), rule('priority')] }],
};

it('changes one condition, also inside of a group, and nothing else', () => {
  const next = changeRule(conditions, [1, 0], { value: ['new'] });
  expect(ruleAt(next, [1, 0])).toEqual({ ...rule('status'), value: ['new'] });
  expect(ruleAt(next, [1, 1])).toEqual(rule('priority'));
  expect(ruleAt(next, [0])).toEqual(rule('topics'));
  expect(changeRule(conditions, [1], { combinator: 'or' }).rules[1]).toMatchObject({
    combinator: 'or',
    rules: [rule('status'), rule('priority')],
  });
});

it('leaves no empty group and no "or" behind', () => {
  const single = changeRule(conditions, [1, 0], null);
  const without = changeRule(single, [1, 0], null);
  expect(without).toEqual({ combinator: 'or', rules: [rule('topics')] });
  expect(changeRule(without, [0], null)).toBe(NO_CONDITIONS);
});

it('adds to the list or to a group, and says where', () => {
  expect(addRule(conditions, [], rule('words'))).toMatchObject({ path: [2] });
  const { conditions: next, path } = addRule(conditions, [1], rule('words'));
  expect(path).toEqual([1, 2]);
  expect(ruleAt(next, path)).toEqual(rule('words'));
});
