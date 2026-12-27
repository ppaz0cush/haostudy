import { describe, expect, it } from 'vitest';
import { fitting, partOf, sizeOf, withShortTexts } from './size';

/** Reads a text to its end, as an AI does. */
function readAll(text: string, room: number): string[] {
  const parts: string[] = [];
  for (let from: number | null = 0; from !== null;) {
    const { part, next } = partOf(text, room, from);
    expect(sizeOf(part)).toBeLessThanOrEqual(room);
    expect(part.length > 0 || text === '').toBe(true);
    parts.push(part);
    from = next;
  }
  return parts;
}

describe('a long text in parts', () => {
  it('has everything once, whatever is in it', () => {
    const vietnamese = 'Tính nhất quán cuối cùng giữa các bản sao. ';
    const texts = [
      '',
      'short',
      vietnamese.repeat(200),
      vietnamese.normalize('NFD').repeat(200),
      '👩‍👩‍👧‍👦🇻🇳👍🏽'.repeat(300),
      'if (a) {\n\t"b\\n"\n}\n'.repeat(300),
      'x'.repeat(5_000),
    ];
    for (const text of texts) expect(readAll(text, 500).join('')).toBe(text);
  });

  it('never cuts an emoji or a letter with its accents', () => {
    for (const letter of ['👩‍👩‍👧‍👦', '🇻🇳', 'ệ'.normalize('NFD'), '😀']) {
      for (const part of readAll(letter.repeat(200), 101)) {
        expect(part.replaceAll(letter, '')).toBe('');
      }
      const inTheMiddle = letter.length + 1;
      expect(partOf(letter.repeat(3), 500, inTheMiddle).part).toBe(letter.repeat(2));
    }
  });

  it('goes on even when there is no room', () => {
    const { part, next } = partOf('😀'.repeat(200), -5);
    expect(next).toBe(part.length);
    expect(next).toBeGreaterThan(0);
  });

  it('ends with a line, or else with a word', () => {
    expect(partOf(`${'a'.repeat(85)}\nb c d e f g h i j k`, 100).part).toBe(`${'a'.repeat(85)}\n`);
    expect(partOf(`${'a'.repeat(90)} ${'b'.repeat(50)}`, 100).part).toBe(`${'a'.repeat(90)} `);
  });

  it('ends after the end', () => {
    expect(partOf('abc', 100, 3)).toEqual({ part: '', next: null });
    expect(partOf('abc', 100, 9_999)).toEqual({ part: '', next: null });
  });
});

it('shortens long texts in a list, wherever they are, and shows it', () => {
  const item = { title: 'Kafka', more: [{ note: 'Độ trễ 😀 '.repeat(500) }], at: null, count: 3 };
  const short = withShortTexts(item);
  expect(short).toMatchObject({ title: 'Kafka', at: null, count: 3 });
  expect(short.more[0]!.note).toMatch(/^Độ trễ 😀 .*…$/);
  expect(sizeOf(short)).toBeLessThan(2_100);
});

it('keeps as many items as there is room for, but at least one', () => {
  const items = ['a'.repeat(98), 'b'.repeat(98), 'c'];
  expect(fitting(items, 1_000)).toHaveLength(3);
  expect(fitting(items, 205)).toHaveLength(2);
  expect(fitting(items, 10)).toHaveLength(1);
  expect(fitting([], 10)).toEqual([]);
});
