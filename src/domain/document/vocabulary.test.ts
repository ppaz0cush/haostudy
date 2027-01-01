import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import { blocksToMarkdown } from './markdown-writer';
import { documentToPlainText } from './plain-text';
import { BLOCK_KINDS } from './vocabulary';

const words = [{ type: 'text' as const, text: 'Words', styles: {} }];
const CONTENT = {
  inline: words,
  plain: words,
  table: { type: 'tableContent' as const, rows: [{ cells: [words] }] },
  none: undefined,
};

/** A block of this kind in which everything that can have a text has one. */
const written = (type: string): DocBlock[] => {
  const { content, props } = BLOCK_KINDS[type]!;
  const texts = Object.entries(props).filter(([, rule]) => rule === 'text');
  return [
    {
      id: type,
      type,
      props: Object.fromEntries(texts.map(([name]) => [name, 'Words'])),
      content: CONTENT[content],
      children: [],
    },
  ];
};

describe('a kind of block with words', () => {
  // The words of a question are on its own page, and those of columns in the blocks inside of them.
  const withoutWords = ['divider', 'question', 'columnList', 'column'];
  it.each(Object.keys(BLOCK_KINDS).filter((type) => !withoutWords.includes(type)))(
    'can be searched and is not missing in Markdown: %s',
    (type) => {
      expect(documentToPlainText(written(type))).toContain('Words');
      expect(blocksToMarkdown(written(type))).toContain('Words');
    },
  );
});
