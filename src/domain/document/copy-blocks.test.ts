import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities';
import { blocksToMarkdown, copyBlocks, headingsOf, markdownToBlocks } from '.';

const idsOf = (blocks: readonly DocBlock[]): string[] =>
  blocks.flatMap(({ id, children }) => [id, ...idsOf(children)]);

describe('a copied text', () => {
  it('says the same in blocks of its own, also in nested ones', () => {
    const original = markdownToBlocks(
      '## Goals\n\n- Fast\n  - Below 100 ms\n\n| A | B |\n| --- | --- |\n| 1 | 2 |',
    );
    const copy = copyBlocks(original, new Map());
    expect(blocksToMarkdown(copy)).toBe(blocksToMarkdown(original));
    const ids = [...idsOf(original), ...idsOf(copy)];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows the copies of the drawings', () => {
    const drawing = {
      id: 'b1',
      type: 'drawing',
      props: { drawingId: 'drw_1' },
      content: undefined,
      children: [],
    };
    const nested = { ...markdownToBlocks('- A')[0]!, children: [drawing] };
    const [copy] = copyBlocks([nested], new Map([['drw_1', 'drw_2']]));
    expect(copy!.children[0]!.props).toEqual({ drawingId: 'drw_2' });
    expect(nested.children[0]!.props).toEqual({ drawingId: 'drw_1' });
  });
});

describe('the headings of a text', () => {
  it('stay with one empty line each, except above a smaller heading', () => {
    const blocks = markdownToBlocks(
      'Intro\n\n## Requirements\n\n### Functional\n\nBuy\n\nPay\n\n## API',
    );
    expect(headingsOf(blocks).map(({ type, props }) => props['level'] ?? type)).toEqual([
      2,
      3,
      'paragraph',
      2,
      'paragraph',
    ]);
  });

  it('are found inside of other blocks as well', () => {
    const [heading] = markdownToBlocks('## Inside');
    const list = { ...markdownToBlocks('- A')[0]!, children: [heading!] };
    expect(headingsOf([list]).map(({ type }) => type)).toEqual(['heading', 'paragraph']);
  });

  it('keep their empty line inside when they fold', () => {
    const [heading, below] = markdownToBlocks('## Deep dives\n\nText');
    const folding = { ...heading!, props: { level: 2, isToggleable: true }, children: [below!] };
    const [kept, ...others] = headingsOf([folding]);
    expect(others).toEqual([]);
    expect(kept!.children).toMatchObject([{ type: 'paragraph', content: [] }]);
  });

  it('are none in a text without headings', () => {
    expect(headingsOf(markdownToBlocks('Only words'))).toEqual([]);
  });
});
