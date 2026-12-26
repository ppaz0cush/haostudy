import { describe, expect, it } from 'vitest';
import { excerptOf, markHits, rateLine } from './hits';
import { queryWords } from './text';

const marked = (text: string, query: string): string =>
  markHits(text, queryWords(query))
    .map((part) => (part.isHit ? `[${part.text}]` : part.text))
    .join('');

describe('emphasized words', () => {
  it.each([
    ['capital letters', 'Overselling is overselling', 'OVERSELL', '[Oversell]ing is [oversell]ing'],
    ['accents', 'Hệ thống phân tán lớn', 'phan tan', 'Hệ thống [phân] [tán] lớn'],
    ['letters with a line', 'Đồng bộ', 'dong', '[Đồng] bộ'],
    ['several words in any order', 'A lock in Redis', 'redis lock', 'A [lock] in [Redis]'],
    ['signs', 'It is 100% (cache)', '100% cache', 'It is [100%] ([cache])'],
    ['one word within another', 'cache caching', 'cach cache', '[cache] [cach]ing'],
    ['nothing', 'Redis', 'kafka', 'Redis'],
  ])('%s', (_, text, query, expected) => {
    expect(marked(text, query)).toBe(expected);
  });

  it('keeps single marks together with their letter', () => {
    expect(marked('Tiếng Việt'.normalize('NFD'), 'viet')).toBe('Tiếng [Việt]'.normalize('NFD'));
  });

  it('prefers the beginning of a word, and is content with a part when there is none', () => {
    expect(marked('phân tán an toàn', 'an')).toBe('phân tán [an] toàn');
    expect(marked('phân tán', 'an')).toBe('ph[ân] t[án]');
  });
});

describe('how well a line fits', () => {
  it.each([
    ['more words', 'a recap of overselling', 'cap first', 'cap overselling'],
    ['the beginning of a word', 'the cap', 'the recap', 'cap'],
    ['words that stand together', 'a rate limit', 'a limit for the rate', 'rate limit'],
  ])('prefers %s', (_, better, worse, query) => {
    const words = queryWords(query);
    expect(rateLine(better, words)).toBeGreaterThan(rateLine(worse, words));
    expect(rateLine(worse, words)).toBeGreaterThan(0);
  });

  it('is 0 without any of the words', () => {
    expect(rateLine('Redis', ['kafka'])).toBe(0);
  });
});

describe('an excerpt', () => {
  const filler = (count: number) => 'something else '.repeat(count);
  const size = { before: 20, length: 60 };

  it('leaves a short text alone', () => {
    expect(excerptOf('Prevent overselling', ['overselling'], size)).toBe('Prevent overselling');
  });

  it('shows whole words around the first hit', () => {
    const text = `${filler(9)}prevent overselling ${filler(9)}`;
    expect(excerptOf(text, ['overselling'], size)).toBe(
      '…else prevent overselling something else something…',
    );
  });

  it('shows the place with the most words', () => {
    const text = `A lock. ${filler(9)}a lock in Redis ${filler(9)}`;
    expect(excerptOf(text, ['redis', 'lock'], size)).toContain('a lock in Redis');
  });

  it('fills the space at the end of the text', () => {
    const excerpt = excerptOf(`${filler(9)}overselling`, ['overselling'], size);
    expect(excerpt).toBe('…something else something else something else overselling');
  });

  it('copes with a text without spaces', () => {
    const excerpt = excerptOf(`${'缓'.repeat(100)}存${'缓'.repeat(100)}`, ['存'], size);
    expect(excerpt).toBe(`…${'缓'.repeat(20)}存${'缓'.repeat(39)}…`);
  });
});
