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
