import { describe, expect, it } from 'vitest';
import { mergeTexts } from './remembered';

const merged = (base: unknown, mine: unknown, theirs: unknown): unknown => {
  const result = mergeTexts(...([base, mine, theirs].map((value) => JSON.stringify(value)) as [string, string, string])); // prettier-ignore
  return result === undefined ? undefined : JSON.parse(result);
};

describe('what was ticked on two computers', () => {
  it.each([
    ['steps with their names', { a: false }, { a: false, b: true }, { a: true }, { a: true, b: true }],
    ['a step that was unticked here', { a: true, b: true }, { b: true }, { a: true, b: true, c: true }, { b: true, c: true }],
    ['deeper inside', { done: { a: true }, note: 'x' }, { done: { a: true, b: true }, note: 'x' }, { done: { a: true, c: true }, note: 'y' }, { done: { a: true, b: true, c: true }, note: 'y' }],
    ['one value for each step', [false, false, false], [true, false, false], [false, false, true], [true, false, true]],
    ['the names of the steps that are done', ['a', 'b'], ['b', 'c'], ['a', 'b', 'd'], ['b', 'd', 'c']],
    ['their numbers', [1], [1, 2], [1, 3, 4], [1, 3, 4, 2]],
    ['tasks with an id', [{ id: 1 }, { id: 2 }], [{ id: 1, done: true }, { id: 2 }], [{ id: 1 }, { id: 2 }, { id: 3 }], [{ id: 1, done: true }, { id: 2 }, { id: 3 }]],
  ])('%s', (_, base, mine, theirs, expected) => {
    expect(merged(base, mine, theirs)).toEqual(expected);
  }); // prettier-ignore

  it('their numbers in a text that is no JSON, and not a number with a comma in it', () => {
    expect(mergeTexts('0', '0,1', '0,2')).toBe('0,2,1');
    expect(mergeTexts(undefined, '3', '0,2')).toBe('0,2,3');
    expect(mergeTexts('1,200', '1,210', '1,220')).toBe('1,210');
  });

  it('the last one counts for what both have changed, and for what nobody can take apart', () => {
    expect(merged({ level: 'mid' }, { level: 'senior' }, { level: 'junior' })).toEqual({ level: 'senior' }); // prettier-ignore
    expect(merged([true], [true, true], [false, false, false])).toEqual([true, true]);
    expect(mergeTexts('light', 'dark', 'blue')).toBe('dark');
    // They would be no column of a board any more.
    expect(merged(['In Progress'], ['Code Review'], ['To do'])).toEqual(['Code Review']);
    expect(merged({ at: '' }, { at: '1/2/2027, 3:05 AM' }, { at: '1/2/2027, 3:04 AM' })).toEqual({ at: '1/2/2027, 3:05 AM' }); // prettier-ignore
    expect(mergeTexts('{"a":1}', 'no JSON', '{"a":2}')).toBe('no JSON');
  });

  it('no step of a list is lost that has no id', () => {
    const [a, b, c] = ['Pods', 'Probes', 'Jobs'].map((text) => ({ text, done: false }));
    const done = { ...a, done: true };
    expect(merged([a], [done], [a, b])).toEqual([done, b]);
    expect(merged([a], [a, c], [a, b, b])).toEqual([a, b, b, c]);
    expect(
      merged(
        [['a', 1]],
        [
          ['a', 1],
          ['b', 2],
        ],
        [
          ['a', 1],
          ['c', 3],
          ['d', 4],
        ],
      ),
    ).toEqual([
      ['a', 1],
      ['c', 3],
      ['d', 4],
      ['b', 2],
    ]);
  });

  it('notes that were written in both places are both there', () => {
    expect(mergeTexts('Kafka', 'Kafka\nacks=all', 'Kafka\nĐã hiểu 🎯')).toBe(
      'Kafka\nacks=all\nĐã hiểu 🎯',
    );
    const [here, there] = ['Consumer groups share the partitions', 'Offsets are kept by the group itself'].map((text) => text.repeat(2)); // prettier-ignore
    expect(merged({ note: '' }, { note: here }, { note: there, x: 1 })).toEqual({
      note: `${here}\n${there}`,
      x: 1,
    });
    // While he goes on writing, nothing comes once more.
    let note = mergeTexts('', here, there);
    let typed = here!;
    for (const letter of 'and more') {
      // The page knows only what it has written itself.
      note = mergeTexts(typed, typed + letter, note);
      typed += letter;
    }
    expect(note).toBe(`${typed}\n${there}`);
    // Once, also when one of them has it already.
    expect(mergeTexts('a', 'a\nb c', 'a\nb c\nd e')).toBe('a\nb c\nd e');
  });

  it('notes that are short are both there as well, when it is sure that they are some', () => {
    expect(merged({ value: '', isNote: true }, { value: 'ask Minh', isNote: true }, { value: 'acks?', isNote: true })).toEqual({ value: 'ask Minh\nacks?', isNote: true }); // prettier-ignore
    expect(merged({ n: '' }, { n: 'read it again on Monday' }, { n: 'acks?' })).toEqual({ n: 'read it again on Monday\nacks?' }); // prettier-ignore
    expect(merged({ day: '' }, { day: 'Saturday, January 2, 2027' }, { day: 'Friday, January 1, 2027' })).toEqual({ day: 'Saturday, January 2, 2027' }); // prettier-ignore
  });

  it('what somebody has written counts more than what is still empty on the other computer', () => {
    // The page had kept nothing before, and writes everything with the first click.
    const mine = { n: '', a: true, b: false, hours: 0, tags: [], week: [true, false] };
    const theirs = { n: 'acks', a: false, b: true, hours: 5, tags: ['x'], week: [false, true] };
    const both = { n: 'acks', a: true, b: true, hours: 5, tags: ['x'], week: [true, true] };
    expect(merged(undefined, mine, theirs)).toEqual(both);
    expect(merged(undefined, theirs, mine)).toEqual(both);
    expect(merged(undefined, { a: false, b: true }, { b: false })).toEqual({ a: false, b: true });
    // He has emptied what he saw, and that was not what is new there.
    expect(merged({ n: 'old' }, { n: '' }, { n: 'old\nnew one' })).toEqual({ n: 'new one' });
    expect(merged({ n: 'old' }, { n: '' }, { n: 'older' })).toEqual({ n: '' });
  });

  it('what only one of them has changed stays as he has written it, to the letter', () => {
    const text = '{ "a" : 1 }';
    expect(mergeTexts(text, text, 'theirs')).toBe('theirs');
    expect(mergeTexts(text, ' mine ', text)).toBe(' mine ');
    expect(mergeTexts(undefined, undefined, 'new there')).toBe('new there');
    expect(mergeTexts(undefined, 'new here', undefined)).toBe('new here');
  });

  it('a reset here is one, and a reset there does not take away what was ticked since', () => {
    expect(mergeTexts('{"a":1}', undefined, '{"a":1,"b":1}')).toBeUndefined();
    expect(mergeTexts('{"a":1}', '{"a":1,"b":1}', undefined)).toBe('{"a":1,"b":1}');
    expect(mergeTexts('{"a":1}', '{"a":1}', undefined)).toBeUndefined();
  });
});
