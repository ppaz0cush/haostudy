import { describe, expect, it } from 'vitest';
import type { DocBlock, DocTable } from '../entities/document';
import { markdownToBlocks } from './markdown-parser';
import { mergeBlocks } from './merge-blocks';

/** "a:text" is a paragraph with the id "a". */
const blocks = (...items: string[]): DocBlock[] =>
  items.map((item) => {
    const [id = '', text = id] = item.split(':');
    return {
      id,
      type: 'paragraph',
      props: {},
      content: [{ type: 'text', text, styles: {} }],
      children: [],
    };
  });
const show = (result: DocBlock[]) =>
  result.map(({ id, content }) => {
    const [first] = content as { text: string }[];
    return first?.text === id ? id : `${id}:${first?.text}`;
  });
const merge = (base: string[], mine: string[], theirs: string[]) =>
  show(mergeBlocks(blocks(...base), blocks(...mine), blocks(...theirs)));

describe('mergeBlocks', () => {
  it('combines changes to different blocks', () => {
    expect(merge(['a', 'b', 'c'], ['a:mine', 'b', 'c'], ['a', 'b', 'c:theirs'])).toEqual([
      'a:mine',
      'b',
      'c:theirs',
    ]);
  });

  it('keeps additions of both sides where they were made', () => {
    expect(merge(['a', 'b'], ['a', 'x', 'b'], ['a', 'b', 'y'])).toEqual(['a', 'x', 'b', 'y']);
    expect(merge(['a'], ['x', 'a'], ['a'])).toEqual(['x', 'a']);
  });

  it('keeps both versions of a block that both sides changed', () => {
    expect(merge(['a', 'b'], ['a:mine', 'b'], ['a:theirs', 'b'])).toEqual([
      'a:mine',
      'a-2:theirs',
      'b',
    ]);
    expect(merge(['a'], ['a:same'], ['a:same'])).toEqual(['a:same']);
    // The second version from an earlier time keeps its id.
    expect(merge(['a', 'a-2:old'], ['a:mine', 'a-2:old'], ['a:theirs', 'a-2:old'])).toEqual([
      'a:mine',
      'a-3:theirs',
      'a-2:old',
    ]);
  });

  it('deletes a block unless the other side changed it', () => {
    expect(merge(['a', 'b'], ['a'], ['a', 'b'])).toEqual(['a']);
    expect(merge(['a', 'b'], ['a'], ['a', 'b:theirs'])).toEqual(['a', 'b:theirs']);
    expect(merge(['a', 'b'], ['a', 'b:mine'], ['a'])).toEqual(['a', 'b:mine']);
  });

  it('respects a new order from either side', () => {
    expect(merge(['a', 'b', 'c'], ['c', 'a', 'b'], ['a', 'b:theirs', 'c'])).toEqual([
      'c',
      'a',
      'b:theirs',
    ]);
    expect(merge(['a', 'b', 'c'], ['a:mine', 'b', 'c'], ['c', 'a', 'b'])).toEqual([
      'c',
      'a:mine',
      'b',
    ]);
  });

  it('keeps everything when two documents were started independently', () => {
    expect(merge([], ['x', 'y'], ['p', 'q']).toSorted()).toEqual(['p', 'q', 'x', 'y']);
  });

  it('does not mistake default properties added by an editor for a change', () => {
    const [table] = markdownToBlocks('| Mode | Loss |\n| --- | --- |\n| RDB | minutes |');
    const [text] = blocks('p:original');
    const cell = (content: unknown) => ({
      type: 'tableCell',
      content,
      props: { colspan: 1, rowspan: 1, textColor: 'default', textAlignment: 'left' },
    });
    const rows = (table!.content as DocTable).rows;
    const completed = [
      { ...text!, props: { textColor: 'default', textAlignment: 'left' } },
      {
        ...table!,
        props: { textColor: 'default' },
        content: {
          ...(table!.content as DocTable),
          columnWidths: [undefined, undefined],
          rows: rows.map(({ cells }) => ({ cells: cells.map(cell) })),
        },
      },
    ] as DocBlock[];
    const mine = [...blocks('p:edited'), table!];
    const merged = mergeBlocks([text!, table!], mine, completed);
    expect(merged.map(({ id }) => id)).toEqual(['p', table!.id]);
    expect(show(merged.slice(0, 1))).toEqual(['p:edited']);
  });

  it('notices changes to properties that do matter', () => {
    const [plain] = blocks('a');
    for (const props of [{ textColor: 'red' }, { level: 2 }, { start: 5 }, { width: 300 }]) {
      const changed = { ...plain!, props } as DocBlock;
      expect(mergeBlocks([plain!], [plain!], [changed])).toEqual([changed]);
      expect(mergeBlocks([changed], [plain!], [changed])).toEqual([plain]);
    }
  });

  it('does not repeat a table that was edited here and only completed by an editor there', () => {
    const [table] = markdownToBlocks('| Mode | Loss |\n| --- | --- |\n| RDB | minutes |');
    const withRows = (change: (cell: unknown) => unknown): DocBlock => {
      const content = table!.content as DocTable;
      const rows = content.rows.map(({ cells }) => ({ cells: cells.map(change) }));
      return { ...table!, content: { ...content, rows } as DocTable };
    };
    const completed = withRows((content) => ({
      type: 'tableCell',
      content,
      props: { colspan: 1, rowspan: 1, textColor: 'default', textAlignment: 'left' },
    }));
    const edited = withRows(() => [{ type: 'text', text: 'edited', styles: {} }]);
    expect(mergeBlocks([table!], [edited], [completed])).toEqual([edited]);
  });

  it('notices that the first row of a table became a header', () => {
    const [table] = markdownToBlocks('| Mode | Loss |\n| --- | --- |\n| RDB | minutes |');
    const { rows } = table!.content as DocTable;
    const plain: DocBlock = { ...table!, content: { type: 'tableContent', rows } };
    const headed: DocBlock = { ...plain, content: { type: 'tableContent', rows, headerRows: 1 } };
    expect(mergeBlocks([plain], [plain], [headed])).toEqual([headed]);
  });

  it('gives a second version ids of its own, also for the blocks inside', () => {
    const [parent] = blocks('a');
    const version = (text: string): DocBlock => ({ ...parent!, children: blocks(`b:${text}`) });
    const merged = mergeBlocks([], [version('mine')], [version('theirs')]);
    expect(merged.map(({ id, children }) => [id, ...show(children)])).toEqual([
      ['a', 'b:mine'],
      ['a-2', 'b-2:theirs'],
    ]);
  });

  it('combines what is indented below a block, and repeats nothing of it', () => {
    const list = (words: string, ...points: string[]): DocBlock => ({
      ...blocks(words)[0]!,
      children: blocks(...points),
    });
    const base = [list('a', 'b', 'c', 'd')];
    const shown = (mine: DocBlock, theirs: DocBlock) =>
      mergeBlocks(base, [mine], [theirs]).map((block) => [...show([block]), show(block.children)]);
    expect(shown(list('a', 'b:mine', 'c', 'd'), list('a', 'b', 'c', 'd:theirs', 'e'))).toEqual([
      ['a', ['b:mine', 'c', 'd:theirs', 'e']],
    ]);
    expect(shown(list('a:mine', 'b', 'c', 'd'), list('a', 'b', 'd', 'c:theirs'))).toEqual([
      ['a:mine', ['b', 'd', 'c:theirs']],
    ]);
    expect(shown(list('a:mine', 'b', 'd'), list('a:theirs', 'b', 'c', 'd:theirs'))).toEqual([
      ['a:mine', ['b', 'd:theirs']],
      ['a-2:theirs', []],
    ]);
  });

  it('does not use an id twice when a block was indented here and changed there', () => {
    const [parent, child] = blocks('a', 'b') as [DocBlock, DocBlock];
    const base = [parent, child];
    const merged = mergeBlocks(
      base,
      [{ ...parent, children: [child] }],
      [parent, ...blocks('b:theirs')],
    );
    expect(show(merged)).toEqual(['a', 'b-2:theirs']);
    expect(show(merged[0]!.children)).toEqual(['b']);

    // Outdented again, both versions remain when the next change is combined.
    const outdented = [parent, ...merged[0]!.children, merged[1]!];
    expect(show(mergeBlocks(merged, outdented, [...merged, ...blocks('c')]))).toEqual([
      'a',
      'b',
      'b-2:theirs',
      'c',
    ]);
  });
});
