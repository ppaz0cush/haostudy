import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import { withFittingColumns } from './columns';
import { headingsOf } from './copy-blocks';
import { removeSection } from './edit-sections';
import { fitsMarkdown } from './markdown-fidelity';
import { markdownToBlocks } from './markdown-parser';
import { blocksToMarkdown } from './markdown-writer';
import { mergeBlocks } from './merge-blocks';
import { documentToPlainText } from './plain-text';

const line = (id: string, text = id): DocBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: text ? [{ type: 'text', text, styles: {} }] : [],
  children: [],
});
const column = (id: string, ...children: DocBlock[]): DocBlock => ({
  id,
  type: 'column',
  props: {},
  children,
});
const columns = (id: string, ...children: DocBlock[]): DocBlock => ({
  id,
  type: 'columnList',
  props: {},
  children,
});
/** “[a b | c] d”: the columns in brackets. */
const sketch = (blocks: readonly DocBlock[]): string =>
  blocks
    .map(({ type, id, content, children }) => {
      if (type === 'columnList') {
        return `[${children.map((one) => (one.type === 'column' ? sketch(one.children) : `?${one.id}`)).join(' | ')}]`;
      }
      const text = Array.isArray(content)
        ? documentToPlainText([line(id, ''), { ...line(id), content }])
        : type;
      return children.length > 0 ? `${text}(${sketch(children)})` : text;
    })
    .join(' ');

const PAGE = [
  line('a'),
  columns('l', column('x', line('b'), line('c')), column('y', line('d'))),
  line('e'),
];

describe('what is no list of columns any more', () => {
  it.each<[string, DocBlock[], string]>([
    ['one column alone', [columns('l', column('x', line('a'), line('b')))], 'a b'],
    ['an empty column', [columns('l', column('x', line('a')), column('y'))], 'a'],
    ['no column at all', [line('a'), columns('l')], 'a'],
    ['a column without a list', [line('a'), column('x', line('b'))], 'a b'],
    [
      'columns in columns, however deep',
      [
        columns(
          'l',
          column('x', line('a'), columns('m', column('v', line('b')), column('w', line('c')))),
          column('y', {
            ...line('d'),
            children: [columns('n', column('p', line('e')), column('q', line('f')))],
          }),
        ),
      ],
      '[a b c | d(e f)]',
    ],
    [
      'blocks between columns',
      [columns('l', column('x', line('a')), line('b'), line('c'))],
      '[a | b c]',
    ],
    ['only blocks', [columns('l', line('a'), line('b'))], 'a b'],
  ])('is taken apart, and no block is lost: %s', (_, blocks, expected) => {
    const fitting = withFittingColumns(blocks);
    expect(sketch(fitting)).toBe(expected);
    expect(withFittingColumns(fitting)).toBe(fitting);
  });

  it('is nothing that fits: that stays the same object, also an empty line alone in a column', () => {
    const blocks = [...PAGE, columns('m', column('v', line('f', '')), column('w', line('g')))];
    expect(withFittingColumns(blocks)).toBe(blocks);
  });
});

describe('two computers', () => {
  const change = (edit: (page: DocBlock[]) => void): DocBlock[] => {
    const page = structuredClone(PAGE);
    edit(page);
    return page;
  };
  const say = (block: DocBlock, text: string) => (block.content = line('', text).content!);

  it('write in different columns, and in different blocks of one: everything is there once', () => {
    const mine = change(([, list]) => {
      say(list!.children[0]!.children[0]!, 'mine');
      list!.children[0]!.props.width = 1.4;
    });
    const theirs = change(([, list]) => {
      say(list!.children[0]!.children[1]!, 'theirs');
      say(list!.children[1]!.children[0]!, 'others');
      list!.children[1]!.children.push(line('new'));
    });
    for (const merged of [mergeBlocks(PAGE, mine, theirs), mergeBlocks(PAGE, theirs, mine)]) {
      expect(sketch(merged)).toBe('a [mine theirs | others new] e');
      expect(merged[1]!.children[0]!.props.width).toBe(1.4);
    }
  });

  it('write in the same block: both versions stand below each other in this column', () => {
    const mine = change(([, list]) => say(list!.children[0]!.children[0]!, 'mine'));
    const theirs = change(([, list]) => say(list!.children[0]!.children[0]!, 'theirs'));
    expect(sketch(mergeBlocks(PAGE, mine, theirs))).toBe('a [mine theirs c | d] e');
  });

  it('take columns apart while the other one writes in them: nothing is lost', () => {
    const apart = [line('a'), line('b'), line('c'), line('e')];
    const theirs = change(([, list]) => say(list!.children[1]!.children[0]!, 'written'));
    for (const merged of [mergeBlocks(PAGE, apart, theirs), mergeBlocks(PAGE, theirs, apart)]) {
      expect(documentToPlainText(merged)).toContain('written');
      expect(withFittingColumns(merged)).toBe(merged);
    }
  });

  it('each delete another column: what is left is not in columns', () => {
    const three = [
      columns('l', column('x', line('a')), column('y', line('b')), column('z', line('c'))),
    ];
    const without = (id: string) => [
      columns('l', ...three[0]!.children.filter((one) => one.id !== id)),
    ];
    expect(sketch(mergeBlocks(three, without('x'), without('y')))).toBe('c');
  });
});

describe('Markdown', () => {
  it('has tags for columns, and comes back the same', () => {
    const markdown = `Before

<columns>
<column width="1.5">

## Left

- One
  - Two

</column>

<column>

\`\`\`html
<column>
\`\`\`

</column>
</columns>

After
`;
    const blocks = markdownToBlocks(markdown);
    expect(blocks.map(({ type }) => type)).toEqual(['paragraph', 'columnList', 'paragraph']);
    expect(blocks[1]!.children.map(({ type, props }) => [type, props])).toEqual([
      ['column', { width: 1.5 }],
      ['column', {}],
    ]);
    expect(blocksToMarkdown(blocks)).toBe(markdown);
    expect(fitsMarkdown(blocks)).toBe(true);
  });

  it('keeps a column in which nothing is written yet', () => {
    const blocks = [columns('l', column('x', line('a')), column('y', line('b', '')))];
    expect(sketch(markdownToBlocks(blocksToMarkdown(blocks)))).toBe('[a | ]');
    expect(fitsMarkdown(blocks)).toBe(true);
  });

  it.each([['<columns>\n<column>\n\nOne\n\n</column>\n</columns>'], ['<column>\nOne\n</column>']])(
    'without a second column is only what stands in it: %s',
    (markdown) => expect(sketch(markdownToBlocks(markdown))).toBe('One'),
  );

  it('that never ends stays words', () => {
    expect(documentToPlainText(markdownToBlocks('<columns>\nOne\n\nTwo'))).toMatch(/One\nTwo/);
  });
});

it('a template keeps its columns when only its headings are taken', () => {
  const heading = { ...line('h'), type: 'heading', props: { level: 2 } };
  const page = [columns('l', column('x', heading, line('a')), column('y', line('b')))];
  expect(sketch(headingsOf(page))).toBe('[h  | ]');
  expect(headingsOf([columns('l', column('x', line('a')), column('y', line('b')))])).toEqual([]);
});

it('removing the only section of a column takes the columns apart', () => {
  const heading = { ...line('h'), type: 'heading', props: { level: 2 } };
  const page = [columns('l', column('x', heading, line('a')), column('y', line('b')))];
  expect(sketch(withFittingColumns(removeSection(page, 'h')))).toBe('b');
});
