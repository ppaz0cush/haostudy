import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import {
  blocksToMarkdown,
  documentToPlainText,
  fitsMarkdown,
  inlineContent,
  inlineToText,
  markdownToBlocks,
  unknownContent,
} from '.';
import { isSameContent } from './same-content';

type Outline = [type: string, text: string, ...children: Outline[]];
const outline = (blocks: readonly DocBlock[]): Outline[] =>
  blocks.map((block) => [
    block.type,
    inlineToText(inlineContent(block)),
    ...outline(block.children),
  ]);

/** Reads it, and makes sure that writing it as Markdown loses nothing. */
function throughMarkdown(markdown: string): DocBlock[] {
  const blocks = markdownToBlocks(markdown);
  expect(fitsMarkdown(blocks)).toBe(true);
  return blocks;
}

describe('a callout in Markdown', () => {
  it('is written as GitHub writes it, with everything that is in it', () => {
    const markdown = [
      '> [!WARNING]',
      '> A lock can **expire** too early.',
      '>',
      '> - Use a fencing token',
      '>   - from the database',
      '>',
      '> ```ts',
      "> const key = '> no quote';",
      '> ```',
      '',
      'After the box',
      '',
    ].join('\n');
    const blocks = throughMarkdown(markdown);
    expect(outline(blocks)).toEqual([
      [
        'callout',
        'A lock can expire too early.',
        ['bulletListItem', 'Use a fencing token', ['bulletListItem', 'from the database']],
        ['codeBlock', "const key = '> no quote';"],
      ],
      ['paragraph', 'After the box'],
    ]);
    expect(blocks[0]!.props.kind).toBe('warning');
    expect(blocksToMarkdown(blocks)).toBe(markdown);
    expect(unknownContent(blocks)).toEqual([]);
    expect(documentToPlainText(blocks)).toContain('Use a fencing token');
  });

  it.each([
    ['small letters', '> [!tip]\n> Text', 'tip', 'Text'],
    ['the text in the same line', '> [!NOTE] Text', 'note', 'Text'],
    ['nothing in it', '> [!CAUTION]', 'caution', ''],
  ])('is read with %s', (_, markdown, kind, text) => {
    const [callout, ...rest] = markdownToBlocks(markdown);
    expect([
      callout!.type,
      callout!.props.kind,
      inlineToText(inlineContent(callout!)),
      rest,
    ]).toEqual(['callout', kind, text, []]);
  });

  it('is a quote if nobody knows its kind, and keeps the words', () => {
    expect(outline(markdownToBlocks('> [!MYSTERY]\n> Text'))).toEqual([
      ['quote', '[!MYSTERY] Text'],
    ]);
  });

  it('stays in the list and in the box in which it is', () => {
    throughMarkdown('- Point\n\n  > [!TIP]\n  > Hint\n');
    expect(outline(throughMarkdown('> [!NOTE]\n> Outside\n>\n> > [!TIP]\n> > Inside\n'))).toEqual([
      ['callout', 'Outside', ['callout', 'Inside']],
    ]);
  });

  it('is a note when nothing is said about its kind', () => {
    const [note] = markdownToBlocks('> [!NOTE]\n> Text');
    expect(isSameContent(note!, { ...note!, props: {} })).toBe(true);
  });
});

describe('a callout as Notion writes it', () => {
  it('ends where its tag ends, and keeps what is in it', () => {
    const blocks = markdownToBlocks(
      '- Point\n\n  <aside>\n  💡 Hint\n\n  - Inside\n\n  </aside>\n\nAfter it',
    );
    expect(outline(blocks)).toEqual([
      ['bulletListItem', 'Point', ['callout', 'Hint', ['bulletListItem', 'Inside']]],
      ['paragraph', 'After it'],
    ]);
  });

  it.each([
    ['💡 Text', 'tip', 'Text'],
    ['⚠️ Text', 'warning', 'Text'],
    ['🦊 Text', 'note', '🦊 Text'],
    ['<img src="/icons/no-entry_red.svg" alt="" width="40px" /> Text', 'caution', 'Text'],
    ['Text', 'note', 'Text'],
  ])('takes its kind from the sign: %s', (inner, kind, text) => {
    const [callout] = markdownToBlocks(`<aside>\n${inner}\n\n</aside>`);
    expect([callout!.props.kind, inlineToText(inlineContent(callout!))]).toEqual([kind, text]);
  });

  it.each(['<aside>\nOne\n\nTwo', 'Write <aside> and </aside> around it'])(
    'is only text when it is written about: %s',
    (markdown) => {
      const blocks = markdownToBlocks(markdown);
      expect(blocks.some(({ type }) => type === 'callout')).toBe(false);
      expect(fitsMarkdown(blocks)).toBe(true);
    },
  );
});

describe('a folded part in Markdown', () => {
  it('is written with its title and with everything that is hidden in it', () => {
    const markdown = [
      '<details>',
      '<summary>Bad: **poll** the database</summary>',
      '',
      'Too many requests.',
      '',
      '- slow',
      '',
      '</details>',
      '',
      'After it',
      '',
    ].join('\n');
    const blocks = throughMarkdown(markdown);
    expect(outline(blocks)).toEqual([
      [
        'toggleListItem',
        'Bad: poll the database',
        ['paragraph', 'Too many requests.'],
        ['bulletListItem', 'slow'],
      ],
      ['paragraph', 'After it'],
    ]);
    expect(blocksToMarkdown(blocks)).toBe(markdown);
  });

  it('can be a heading, and can contain another one', () => {
    const blocks = throughMarkdown(
      '<details>\n<summary><h2>Deep dives</h2></summary>\n\n<details>\n<summary>Great</summary>\n\nQueue\n\n</details>\n\n</details>\n',
    );
    expect(outline(blocks)).toEqual([
      ['heading', 'Deep dives', ['toggleListItem', 'Great', ['paragraph', 'Queue']]],
    ]);
    expect(blocks[0]!.props).toMatchObject({ level: 2, isToggleable: true });
  });

  it('loses nothing when its end is missing', () => {
    expect(documentToPlainText(markdownToBlocks('<details>\nOne\n\nTwo'))).toMatch(/One\nTwo/);
  });

  it('does not begin or end where somebody only writes about it', () => {
    const text = 'Write <details> and </details> around it';
    const block: DocBlock = {
      id: 'b',
      type: 'paragraph',
      props: {},
      content: [{ type: 'text', text, styles: {} }],
      children: [],
    };
    const inside = { ...block, type: 'toggleListItem', children: [block] };
    expect(outline(markdownToBlocks(blocksToMarkdown([inside])))).toEqual([
      ['toggleListItem', text, ['paragraph', text]],
    ]);
  });
});

it('keeps all six levels of headings', () => {
  const levels = throughMarkdown('# A\n\n## B\n\n### C\n\n#### D\n\n##### E\n\n###### F\n');
  expect(levels.map(({ props }) => props.level)).toEqual([1, 2, 3, 4, 5, 6]);
});
