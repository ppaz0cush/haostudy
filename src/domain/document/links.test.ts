import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities';
import { linkedItem, linksIn, markdownToBlocks } from '.';

const flashSale = { type: 'concept', id: 'cpt_flash-sale' };

describe('what a link leads to', () => {
  it.each([
    ['/concepts/cpt_flash-sale', flashSale],
    ['/questions/qst_1', { type: 'question', id: 'qst_1' }],
    ['http://localhost:5180/concepts/cpt_flash-sale', flashSale],
    ['/concepts/cpt_flash-sale#block-1', flashSale],
    ['/concepts/cpt_flash-sale?peek=question:qst_1', flashSale],
    ['/boards/brd_1', null],
    ['/concepts/', null],
    ['/concepts/cpt_flash-sale/more', null],
    ['https://redis.io/docs/concepts/cpt_flash-sale', null],
    ['mailto:me@example.com', null],
  ])('%s', (href, expected) => {
    expect(linkedItem(href)).toEqual(expected);
  });
});

it('finds links wherever a text can have them, with their block', () => {
  const blocks: DocBlock[] = markdownToBlocks(
    [
      'See [the pattern](/concepts/cpt_a) and [redis](https://redis.io), then [again](/concepts/cpt_a).',
      '- One\n  - Two with [a problem](/questions/qst_b)',
      '| Tool | Why |\n| --- | --- |\n| x | [Lock](/concepts/cpt_c) |',
      '```\n[not a link](/concepts/cpt_d)\n```',
    ].join('\n\n'),
  );
  const [paragraph, list, table] = blocks;
  expect(linksIn(blocks)).toEqual([
    { type: 'concept', id: 'cpt_a', blockId: paragraph!.id },
    { type: 'concept', id: 'cpt_a', blockId: paragraph!.id },
    { type: 'question', id: 'qst_b', blockId: list!.children[0]!.id },
    { type: 'concept', id: 'cpt_c', blockId: table!.id },
  ]);
});
