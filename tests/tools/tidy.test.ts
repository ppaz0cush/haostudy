import { expect, it } from 'vitest';
import { findReplaced } from '../../tools/backup/tidy.ts';

const nameOf = (day: string, time = '0900-00') => `haostudy-${day}-${time}.zip`;

/** The days before a day, with it. */
const daysUntil = (last: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) =>
    new Date(Date.parse(last) - index * 86_400_000).toISOString().slice(0, 10),
  );

it('keeps the last backup of 7 days, 5 weeks and 12 months', () => {
  const names = daysUntil('2026-12-25', 800).map((day) => nameOf(day));
  const replaced = new Set(findReplaced(names));
  expect(names.filter((name) => !replaced.has(name))).toEqual(
    `2026-12-25 2026-12-24 2026-12-23 2026-12-22 2026-12-21 2026-12-20 2026-12-19
     2026-12-13 2026-12-06 2026-11-30 2026-11-29
     2026-10-31 2026-09-30 2026-08-31 2026-07-31 2026-06-30 2026-05-31 2026-04-30 2026-03-31 2026-02-28 2026-01-31`
      .split(/\s+/)
      .map((day) => nameOf(day)),
  );
});

it('counts only days on which there was a backup, so that a long pause deletes nothing', () => {
  const names = ['2020-01-01', '2021-01-01', '2022-01-01'].map((day) => nameOf(day));
  expect(findReplaced(names)).toEqual([]);
});

it('keeps the last one of a day', () => {
  const names = [nameOf('2026-12-25', '0900-00'), nameOf('2026-12-25', '2100-59')];
  expect(findReplaced(names)).toEqual([names[0]]);
});

it('never mentions other files, or a backup with problems', () => {
  const kept = daysUntil('2026-12-25', 400).map((day) => nameOf(day));
  const others = [
    'haostudy-2020-01-01-0900-00-with-problems.zip',
    'haostudy-2020-01-01-0900-00.zip.part',
    'my haostudy-2020-01-01-0900-00.zip',
    'haostudy-2020-99-01-0900-00.zip',
    'haostudy-2020-01-01.zip',
    'holiday.jpg',
  ];
  expect(findReplaced([...others, ...kept]).filter((name) => others.includes(name))).toEqual([]);
});
