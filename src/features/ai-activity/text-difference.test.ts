import { describe, expect, it } from 'vitest';
import { blocksToMarkdown, markdownToBlocks, type DocBlock } from '@/domain';
import { differenceOf } from './text-difference';

const START = markdownToBlocks(
  'Một 🙂\n\n```sql\nSELECT 1;\n```\n\n- ngoài\n  - trong\n\nBốn',
  'start',
);
const say = (from: readonly DocBlock[], to: readonly DocBlock[]) =>
  differenceOf(from, to).map(({ kind, blocks }) => `${kind}: ${blocksToMarkdown(blocks).trim()}`);
const added = (markdown: string) => markdownToBlocks(markdown, 'added');

describe('the difference between two texts', () => {
  it('shows a new text as a whole, and one that is gone', () => {
    expect(differenceOf([], START)).toEqual([{ kind: 'added', blocks: START }]);
    expect(differenceOf(START, [])).toEqual([{ kind: 'removed', blocks: START }]);
    expect(differenceOf([], [])).toEqual([]);
  });

  it('shows what is gone where it was, and what is new where it is', () => {
    const [one, code, list, four] = START as [DocBlock, DocBlock, DocBlock, DocBlock];
    expect(say(START, [one, ...added('Mới'), list, four])).toEqual([
      'same: Một 🙂',
      'added: Mới',
      'removed: ```sql\nSELECT 1;\n```',
      `same: ${blocksToMarkdown([list, four]).trim()}`,
    ]);
    expect(say(START, [code, list, ...added('Cuối')])).toEqual([
      'removed: Một 🙂',
      `same: ${blocksToMarkdown([code, list]).trim()}`,
      'added: Cuối',
      'removed: Bốn',
    ]);
  });

  it('shows only the inner item of a list when nothing else has changed', () => {
    const list = START[2]!;
    const [inner] = markdownToBlocks('- đã sửa', 'inner');
    const changed = { ...list, children: [{ ...inner, id: list.children[0]!.id } as DocBlock] };
    expect(say([list], [changed])).toEqual(['removed: - trong', 'added: - đã sửa']);
  });
});
