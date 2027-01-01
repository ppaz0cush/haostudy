import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities';
import {
  linkedItem,
  linksIn,
  linksInDrawing,
  markdownToBlocks,
  storedLink,
  withStoredLinks,
} from '.';

const flashSale = { type: 'concept', id: 'cpt_flash-sale' };

describe('what a link leads to', () => {
  it.each([
    ['/concepts/cpt_flash-sale', flashSale],
    ['/questions/qst_1', { type: 'question', id: 'qst_1' }],
    ['http://localhost:5180/concepts/cpt_flash-sale', flashSale],
    ['/concepts/cpt_flash-sale#block-1', flashSale],
    ['/concepts/cpt_flash-sale?peek=question:qst_1', flashSale],
    ['/main/concepts/cpt_flash-sale', flashSale],
    ['https://study.example/main/concepts/cpt_flash-sale?peek=question:qst_1#block-1', flashSale],
    ['/draft/concepts/cpt_flash-sale', flashSale],
    ['/wiki/concepts/cpt_flash-sale#block-1', flashSale],
    ['/boards/brd_1', null],
    ['/mainland/concepts/cpt_flash-sale', null],
    ['/main/draft/concepts/cpt_flash-sale', null],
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

it('finds what a drawing leads to, whichever form its address has', () => {
  const elements = [
    '/concepts/cpt_a',
    '/main/concepts/cpt_b#block',
    'https://study.example/main/questions/qst_c?peek=concept:cpt_x',
    'https://study.example/draft/concepts/cpt_d',
    '/wiki/concepts/cpt_e',
    '/mainland/concepts/cpt_f',
  ].map((link) => ({ link }));
  expect(linksInDrawing(JSON.stringify({ elements })).map(({ id }) => id)).toEqual([
    'cpt_a',
    'cpt_b',
    'qst_c',
    'cpt_d',
    'cpt_e',
  ]);
});

describe('a link is stored without the address of the main workspace', () => {
  it.each([
    ['/main/concepts/cpt_1?peek=question:qst_1#b', '/concepts/cpt_1?peek=question:qst_1#b'],
    ['/main/revision', '/revision'],
    ['https://study.example/main/boards/brd_1', 'https://study.example/boards/brd_1'],
    [
      'https://study.example/main/boards?peek=concept%3Acpt_1',
      'https://study.example/boards?peek=concept%3Acpt_1',
    ],
  ])('%s', (href, stored) => {
    expect(storedLink(href, 'main')).toBe(stored);
  });

  it.each([
    '/concepts/cpt_1',
    '/draft/concepts/cpt_1',
    'https://study.example/draft/concepts/cpt_1',
    '/wiki/concepts/cpt_1',
    '/mainland/concepts/cpt_1',
    // Other websites, which would lead somewhere else without it.
    'https://docs.example.com/main/concepts/intro',
    'https://github.com/someone/project/blob/main/concepts/cpt_1',
    'https://docs.example.com/main/guide#cpt_1',
    'mailto:me@example.com',
    '',
  ])('and %s stays as it is', (href) => {
    expect(storedLink(href, 'main')).toBe(href);
  });

  it.each(['draft', 'wiki', 'tech', 'life'] as const)(
    'but in %s, only an address with the website is clear without it',
    (space) => {
      expect(storedLink('/main/concepts/cpt_1', space)).toBe('/main/concepts/cpt_1');
      expect(storedLink('https://study.example/main/concepts/cpt_1', space)).toBe(
        'https://study.example/concepts/cpt_1',
      );
    },
  );

  it('everywhere in a text, whose words stay as they are', () => {
    const text = (path: string) =>
      markdownToBlocks(
        [
          `See /main/concepts/cpt_a and [/main/concepts/cpt_a](${path}/concepts/cpt_a) **now**.`,
          `- One\n  - Two with [a problem](${path}/questions/qst_b)`,
          `| Tool |\n| --- |\n| [Lock](${path}/concepts/cpt_c) |`,
          'Nothing',
        ].join('\n\n'),
        'blk-',
      );
    const blocks = text('/main');
    const stored = withStoredLinks(blocks, 'main');
    expect(stored).toEqual(text(''));
    // Comparing two states of a long text takes no time then.
    expect(stored.at(-1)).toBe(blocks.at(-1));
    expect(withStoredLinks(stored, 'main').every((block, at) => block === stored[at])).toBe(true);
  });
});
