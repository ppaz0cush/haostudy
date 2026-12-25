import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import { blocksToMarkdown, markdownToBlocks } from '.';

const block = (type: string, text: string, styles = {}): DocBlock => ({
  id: 'b',
  type,
  props: type === 'codeBlock' ? { language: 'text' } : {},
  content: [{ type: 'text', text, styles }],
  children: [],
});
const readAgain = (written: DocBlock) => markdownToBlocks(blocksToMarkdown([written]))[0]?.content;

describe('writing code as Markdown', () => {
  it.each([
    ['its own fences', 'Before\n```js\nlet a;\n```\nAfter'],
    ['several empty lines', 'one\n\n\n\ntwo'],
  ])('keeps %s', (_, code) => {
    const written = block('codeBlock', code);
    expect(readAgain(written)).toEqual(written.content);
  });

  it('keeps a backtick within a line', () => {
    const written = block('paragraph', 'a `quoted` name', { code: true });
    expect(readAgain(written)).toEqual(written.content);
  });

  it('separates blocks by one empty line, also when empty ones are between them', () => {
    const blocks = [block('paragraph', 'One'), block('paragraph', ''), block('paragraph', 'Two')];
    expect(blocksToMarkdown(blocks)).toBe('One\n\nTwo\n');
  });
});
