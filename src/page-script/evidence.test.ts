import { describe, expect, it } from 'vitest';
import { isCounted, isKeptIn } from './evidence';

interface Case {
  place?: string;
  isAtOnce?: boolean;
  kind?: string;
  value?: string | boolean;
  id?: string;
  boxes?: number;
  choices?: string[];
}
/** What a page has written when he has ticked "Partitions", and whether that brings the tick back the next time. */
const keeps = (before: unknown, after: unknown, given: Case = {}) => {
  const { place = 'plan', isAtOnce = true, boxes = 3, ...field } = given;
  const text = (content: unknown) =>
    content === undefined || typeof content === 'string' ? content : JSON.stringify(content);
  const written = { place, before: text(before), after: text(after), isAtOnce };
  const ticked = { kind: 'checkbox', value: true, id: 'step-2', label: 'partitions', choices: [] };
  return isKeptIn(written, { ...ticked, ...field }, boxes);
};

describe('a step is kept', () => {
  it.each([
    ['by its id', undefined, { 'step-2': true }],
    ['by its words, in a list', ['Offsets'], ['Offsets', 'Partitions']],
    ['as it is taken out of it', ['Offsets', 'Partitions'], ['Offsets']],
    ['by its place', undefined, { 0: true }],
    ['by its place, as a number', { 0: 1 }, { 0: 1, 2: 1 }],
    ['by its place, in a list', [0], [0, 2]],
    ['by its place, in a list without JSON', '0,1', '0,1,2'],
    ['one after the other', [true, false, false], [true, true, false]],
    ['as a task', [{ text: 'Partitions', done: false }], [{ text: 'Partitions', done: true }]],
    ['with a word for what it is', { 'step-2': 'todo' }, { 'step-2': 'done' }],
    ['under the day', { '2027-01-02': {} }, { '2027-01-02': { 'step-2': true } }],
    [
      'among other things',
      { theme: 'dark', done: [] },
      { theme: 'dark', done: ['step-2'], at: '2027-01-02' },
    ],
  ])('%s', (_, before, after) => expect(keeps(before, after)).toBe(true));

  it('in a place of its own', () => {
    expect(keeps(undefined, 'true', { place: 'box-2' })).toBe(true);
    expect(keeps(undefined, '1', { place: 'step-2' })).toBe(true);
    expect(keeps('0', '1', { place: 'task7' })).toBe(true);
  });
});

describe('a step is not kept', () => {
  it.each([
    ['how many there are', { done: 5 }, { done: 6 }],
    ['the first one of many', { done: 0 }, { done: 1 }],
    ['points', '20', '40'],
    ['how far he is', '40%', '60%'],
    ['the last one', { last: 'Offsets' }, { last: 'Partitions' }],
    ['the day', { days: {} }, { days: { '2027-01-02': true } }],
    ['the days', ['2027-01-01'], ['2027-01-01', '2027-01-02']],
    ['a clock', { running: true, seconds: 1 }, { running: true, seconds: 2 }],
    ['how it looks', { dark: false }, { dark: true }],
    ['nothing new', { 'step-2': true }, { 'step-2': true }],
  ])('by %s', (_, before, after) => expect(keeps(before, after)).toBe(false));

  it('by what the page writes later, unless that names it or has all of them', () => {
    const later = { isAtOnce: false };
    expect(keeps(undefined, { other: true }, later)).toBe(false);
    expect(keeps(undefined, [true, false, false], later)).toBe(true);
    expect(keeps(undefined, [true, false, false], { ...later, boxes: 0 })).toBe(false);
    expect(keeps([], ['Partitions'], later)).toBe(true);
  });
});

it('words and choices are kept as they are, and not as a part of something else', () => {
  const words = { kind: 'text', isAtOnce: false };
  expect(keeps({}, { hours: '5' }, { ...words, value: '5' })).toBe(true);
  expect(keeps({}, { hours: 5 }, { ...words, value: '5' })).toBe(true);
  expect(keeps({}, { hours: 50 }, { ...words, value: '5' })).toBe(false);
  expect(keeps('', 'acks="all"\n🎯', { ...words, value: 'acks="all"\n🎯' })).toBe(true);
  expect(keeps({ a: 'x' }, {}, { ...words, value: 'x' })).toBe(false);
  expect(keeps({}, {}, { ...words, value: '' })).toBe(false);
  const choice = { kind: 'select', value: 'In progress', choices: ['2'] };
  expect(keeps({ status: '1' }, { status: '2' }, choice)).toBe(true);
  expect(keeps({ q1: 'a' }, { q1: 'b' }, { kind: 'radio', id: 'q1=b' })).toBe(true);
});

it('points are counted, and steps are not', () => {
  const counted = (before: string | undefined, after: string) =>
    isCounted({ place: 'x', before, after, isAtOnce: true });
  expect(counted('20', '40')).toBe(true);
  expect(counted(undefined, '{"points":20}')).toBe(true);
  expect(counted('{"a":false}', '{"a":true}')).toBe(false);
});
