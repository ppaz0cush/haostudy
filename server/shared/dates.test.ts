import { describe, expect, it } from 'vitest';
import type { DateFilter } from '@/domain';
import { startProgram } from '../testing/program';
import { concept } from '../testing/records';
import { dateFilterFrom, isWithin, textOfDates } from './dates';

const now = Date.parse('2027-01-10T17:30:00.000Z');
/** From when until when a filter lets something through. */
const spanOf = (filter: DateFilter, timeZone: string) =>
  isWithin('t.updated_at', filter, timeZone, now).map(({ sql, values }) => [
    sql.replace('t.updated_at ', ''),
    values[0],
  ]);
const on = (day: string): DateFilter => ({ type: 'between', from: day, to: day });

describe('the days of a filter', () => {
  it('are those of the time zone', () => {
    const lately: DateFilter = { type: 'last', days: 7 };
    expect(spanOf(lately, 'UTC')).toEqual([['>= ?', '2027-01-04T00:00:00.000Z']]);
    // It is the 11th there already.
    expect(spanOf(lately, 'Asia/Tokyo')).toEqual([['>= ?', '2027-01-04T15:00:00.000Z']]);
    expect(spanOf(on('2027-01-10'), 'America/New_York')).toEqual([
      ['>= ?', '2027-01-10T05:00:00.000Z'],
      ['< ?', '2027-01-11T05:00:00.000Z'],
    ]);
    expect(spanOf(on('2027-01-10'), 'Asia/Kathmandu')[0]).toEqual([
      '>= ?',
      '2027-01-09T18:15:00.000Z',
    ]);
  });

  it.each([
    ['23 hours', 'Europe/Berlin', '2026-03-29', '2026-03-28T23:00', '2026-03-29T22:00'],
    ['25 hours', 'Europe/Berlin', '2026-10-25', '2026-10-24T22:00', '2026-10-25T23:00'],
    ['no midnight', 'America/Santiago', '2025-09-07', '2025-09-07T04:00', '2025-09-08T03:00'],
    ['two midnights', 'America/Havana', '2025-11-02', '2025-11-02T04:00', '2025-11-03T05:00'],
    [
      'an end before 24:00',
      'America/Santiago',
      '2026-04-05',
      '2026-04-05T04:00',
      '2026-04-06T04:00',
    ],
    ['no hour at all', 'Pacific/Apia', '2011-12-30', '2011-12-30T10:00', '2011-12-30T10:00'],
  ])('can have %s when clocks are changed', (_, timeZone, day, from, to) => {
    expect(spanOf(on(day), timeZone)).toEqual([
      ['>= ?', `${from}:00.000Z`],
      ['< ?', `${to}:00.000Z`],
    ]);
  });

  it('can be the first and the last ones that there are', () => {
    for (const timeZone of ['UTC', 'Asia/Tokyo', 'America/New_York']) {
      const [first, last] = spanOf(
        { type: 'between', from: '0001-01-01', to: '9999-12-31' },
        timeZone,
      );
      expect(first![1]! < '2026').toBe(true);
      expect(last![1]! > '2026' && last![1]! < 'A').toBe(true);
    }
  });
});

it('a filter can be said in one text, and be read from it', () => {
  for (const text of ['1', '30', '2027-01-01..2027-01-31', '2027-01-01..', '..2027-01-31', '..'])
    expect(textOfDates(dateFilterFrom(text)!)).toBe(text);
  for (const wrong of [
    '',
    '0',
    '-7',
    '7.5',
    '36501',
    '2027-01-01',
    '2027-02-30..',
    'a..b',
    '1..2..3',
  ])
    expect(dateFilterFrom(wrong), wrong).toBeNull();
});

it('a list has the days of the time zone that is asked for, and those of UTC otherwise', async () => {
  const program = await startProgram();
  await program.store([
    concept('cpt_evening', { updatedAt: '2027-01-09T16:00:00.000Z' }),
    concept('cpt_night', { updatedAt: '2027-01-10T23:59:59.999Z' }),
  ]);
  const find = async (query: string) =>
    (await program.ask<{ items: { id: string }[] }>('GET', `/concepts?${query}`)).items.map(
      ({ id }) => id,
    );
  const query = 'updated=2027-01-10..2027-01-10';
  expect(await find(query)).toEqual(['cpt_night']);
  expect(await find(`${query}&timeZone=Asia/Tokyo`)).toEqual(['cpt_evening']);
});

it.each([
  ['updated=2027-01-10', 'updated: has to be a number of days'],
  ['created=0', 'created: has to be a number of days'],
  ['created=', 'created: has to be a number of days'],
  ['updated=7&timeZone=Mars/Base', 'timeZone: has to be the name of a time zone'],
])('a list refuses %s', async (query, why) => {
  const program = await startProgram();
  expect(await program.ask('GET', `/concepts?${query}`)).toMatchObject({
    error: { code: 'bad_request', message: expect.stringContaining(why) },
  });
});
