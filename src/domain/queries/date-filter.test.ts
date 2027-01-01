import { expect, it } from 'vitest';
import { matchesDate } from './date-filter';

const today = new Date(2027, 0, 10, 9);
const at = (day: number, hour = 12) => new Date(2027, 0, day, hour).toISOString();

it('compares dates by the days of the user', () => {
  expect(matchesDate(at(10, 0), { type: 'last', days: 1 }, today)).toBe(true);
  expect(matchesDate(at(9, 23), { type: 'last', days: 1 }, today)).toBe(false);
  expect(matchesDate(at(4), { type: 'last', days: 7 }, today)).toBe(true);
  expect(matchesDate(at(3), { type: 'last', days: 7 }, today)).toBe(false);
  const range = { type: 'between', from: '2027-01-04', to: '2027-01-05' } as const;
  expect([3, 4, 5, 6].map((day) => matchesDate(at(day, 23), range, today))).toEqual([
    false,
    true,
    true,
    false,
  ]);
  expect(matchesDate(at(9), { ...range, to: null }, today)).toBe(true);
});

it('takes more days than there have been as all of them', () => {
  expect(matchesDate(at(1), { type: 'last', days: 1e12 }, today)).toBe(true);
});
