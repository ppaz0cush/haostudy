import { expect, it } from 'vitest';
import { advanceClock } from '.';

const NOW = 1_800_000_000_000;

it.each([
  ['begins with the first look', null, 10],
  ['counts what has passed', 1, 11],
  ['counts a reload', 40, 50],
  ['does not count a night', 8 * 3600, 10],
  ['does not go back with the clock of the computer', -10, 10],
])('%s', (_, ago, seconds) => {
  const seenAt = ago === null ? null : NOW - ago * 1000;
  expect(advanceClock({ seconds: 10, seenAt }, NOW)).toEqual({ seconds, seenAt: NOW });
});
