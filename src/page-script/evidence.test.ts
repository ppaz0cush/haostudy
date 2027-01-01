import { describe, expect, it } from 'vitest';
import { examine } from './evidence';

interface Case {
  place?: string;
  isAtOnce?: boolean;
  kind?: string;
  value?: string | boolean;
  id?: string;
  boxes?: number;
  choices?: string[];
  label?: string;
  group?: string;
}
/** What a page has written when he has ticked "Partitions", and whether that brings the tick back the next time. */
const keeps = (before: unknown, after: unknown, given: Case = {}) => {
  const { place = 'plan', isAtOnce = true, boxes = 3, ...field } = given;
  const text = (content: unknown) =>
    content === undefined || typeof content === 'string' ? content : JSON.stringify(content);
  const written = { place, before: text(before), after: text(after), isAtOnce };
  const ticked = { kind: 'checkbox', value: true, id: 'step-2', label: 'partitions', choices: [], group: '' }; // prettier-ignore
  return examine(written).keeps({ ...ticked, ...field }, isAtOnce, boxes);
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
    ['as the first one of a list without JSON', undefined, '0'],
    ['as the second one of it', '0', '0,2'],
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

  it.each([
    ['with the days on which he has done it', [{ name: 'Partitions', dates: [] }], [{ name: 'Partitions', dates: ['2027-01-02'] }]],
    ['and each of them as true', { Partitions: {} }, { Partitions: { '2027-01-02': true } }],
    ['by the place of the habit', { h0: {}, h1: {} }, { h0: {}, h1: { '2027-01-02': true } }],
    ['in the columns of a week', [{ name: 'Partitions', done: {} }], [{ name: 'Partitions', done: { '2027-01-02': true } }], 'partitions sat'],
    ['in the box of that day', {}, { '2027-01-05': true }, '5'],
    ['in the box of that day, with its name', {}, { '2027-01-05': true }, 'tue 5'],
  ])('in a page for habits, %s', (_, before, after, label = 'partitions') => {
    expect(keeps(before, after, { label, id: '' })).toBe(true);
  }); // prettier-ignore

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
    [
      'the days, in a plan with its name',
      { 'kafka-plan': { days: [] } },
      { 'kafka-plan': { days: ['2027-01-02'] } },
    ],
    ['points with a comma', '1,180', '1,200'],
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
  const answer = { kind: 'radio', id: 'q1=2', group: 'q1', label: 'gamma', choices: ['2'] };
  expect(keeps({ q1: '1' }, { q1: '2' }, answer)).toBe(true);
  expect(keeps([], ['2'], answer)).toBe(true);
  expect(keeps({}, { first: 'Gamma' }, answer)).toBe(true);
  // So many were right.
  expect(keeps(undefined, { best: 2 }, answer)).toBe(false);
  expect(keeps(undefined, '2', answer)).toBe(false);
});

it('points become more, and steps and times do not', () => {
  const counted = (before: string | undefined, after: string) =>
    examine({ place: 'x', before, after, isAtOnce: true }).hasCounted;
  expect(counted('20', '40')).toBe(true);
  expect(counted('{"points":20,"by":"me"}', '{"points":30,"by":"me"}')).toBe(true);
  expect(counted('60%', '20%')).toBe(false);
  expect(counted(undefined, '20')).toBe(false);
  expect(counted('1798840000000', '1798850000000')).toBe(false);
  expect(counted('{"a":false}', '{"a":true}')).toBe(false);
});

it('is quick, also when everything was ticked at once', () => {
  const steps = Array.from({ length: 2_000 }, (_, index) => [`step ${index}`, true]);
  const start = performance.now();
  const evidence = examine({ place: 'x', before: '{}', after: JSON.stringify(Object.fromEntries(steps)), isAtOnce: false }); // prettier-ignore
  for (const [label] of steps) {
    const field = { kind: 'checkbox', id: '', label: String(label), value: true, choices: [], group: '' }; // prettier-ignore
    expect(evidence.keeps(field, false, 2_000)).toBe(true);
  }
  expect(performance.now() - start).toBeLessThan(2_000);
});
