import { expect, it } from 'vitest';
import { freePageLink, isPageLink, toPageLink } from './page-link';

it.each([
  ['Kafka ACK: acks=0, 1, all', 'kafka-ack-acks-0-1-all'],
  ['Đồng bộ hóa dữ liệu 🎯', 'dong-bo-hoa-du-lieu'],
  ['two_words', 'two_words'],
  [`-${'long '.repeat(40)}`, 'long-'.repeat(20).slice(0, 99)],
  ['🎯', ''],
])('a page called “%s” gets a link that can stand in an address', (name, link) => {
  expect(toPageLink(name)).toBe(link);
  expect(isPageLink(link)).toBe(link !== '');
});

it('a link that is taken gets the next free number, also when it is as long as possible', () => {
  expect(freePageLink('kafka', new Set())).toBe('kafka');
  expect(freePageLink('kafka', new Set(['kafka', 'kafka-2']))).toBe('kafka-3');
  const longest = 'k'.repeat(100);
  const next = freePageLink(longest, new Set([longest]));
  expect(next).toMatch(/^k+-2$/);
  expect(isPageLink(next)).toBe(true);
});
