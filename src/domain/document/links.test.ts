import { describe, expect, it } from 'vitest';
import { conceptOfLink } from './links';

/** `server/uses/links.test.ts` compares this with what the database says, for addresses that nobody would think of. */
describe('the concept that an address leads to', () => {
  it.each([
    ['/concepts/cpt_flash-sale', 'cpt_flash-sale'],
    ['/concepts/cpt_flash-sale#blk_1', 'cpt_flash-sale'],
    ['/concepts/cpt_flash-sale?drawing=drw_1#blk_1', 'cpt_flash-sale'],
    ['/life/concepts/cpt_flash-sale', 'cpt_flash-sale'],
    ['http://localhost:5180/concepts/cpt_flash-sale', 'cpt_flash-sale'],
    ['https://study.example/tech/concepts/cpt_flash-sale?peek=concept:cpt_2', 'cpt_flash-sale'],
    ['/folders/fol_1', null],
    ['/concepts/', null],
    ['/concepts/cpt_flash-sale/more', null],
    ['/technology/concepts/cpt_flash-sale', null],
    ['/tech/life/concepts/cpt_flash-sale', null],
    ['https://redis.io/docs/concepts/cpt_flash-sale', null],
    ['mailto:me@example.com', null],
  ])('%s', (href, expected) => {
    expect(conceptOfLink(href)).toBe(expected);
  });
});
