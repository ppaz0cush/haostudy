import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities';
import {
  blocksToMarkdown,
  documentToPlainText,
  fitsMarkdown,
  isEmptyDocument,
  linesToBlocks,
  markdownToBlocks,
  referencedDrawingIds,
  replaceWithMarkdown,
  unknownContent,
} from '.';

const SAMPLE = `Redis keeps **all data** in memory and uses \`epoll\`; see [the docs](https://redis.io/docs).

## Persistence

- RDB snapshots
  - *fast* restarts
  - may lose minutes
- AOF
1. Fork the process
2. Write the file
- [x] Read
- [ ] Practise

> Durability is a trade-off.

\`\`\`bash
redis-cli CONFIG SET appendonly yes
# not a heading
\`\`\`

| Mode | Loss |
| --- | --- |
| RDB | minutes |
| AOF \\| both | ~~none~~ one second |

---

![Slots](attachment:att_1)
`;

describe('markdown', () => {
  const blocks = markdownToBlocks(SAMPLE);

  it('recognizes every supported block', () => {
    expect(blocks.map((block) => block.type)).toEqual([
      'paragraph',
      'heading',
      'bulletListItem',
      'bulletListItem',
      'numberedListItem',
      'numberedListItem',
      'checkListItem',
      'checkListItem',
      'quote',
      'codeBlock',
      'table',
      'divider',
      'image',
    ]);
    expect(blocks[2]?.children).toHaveLength(2);
    expect(blocks[6]?.props.checked).toBe(true);
    expect(blocks[9]?.props.language).toBe('bash');
    expect(blocks[10]?.content).toMatchObject({ headerRows: 1 });
  });

  it('survives a round trip through export and import', () => {
    const again = markdownToBlocks(blocksToMarkdown(blocks));
    expect(again).toEqual(blocks);
  });

  it('keeps drawings', () => {
    const drawing = '![Failover](drawing:drw_1)';
    const [block] = markdownToBlocks(drawing);
    expect(block).toMatchObject({ type: 'drawing', props: { drawingId: 'drw_1' } });
    expect(blocksToMarkdown([block!]).trim()).toBe(drawing);
    const nested = markdownToBlocks(`- Point\n\n  ${drawing}\n\n![Slots](attachment:att_1)`);
    expect(referencedDrawingIds(nested)).toEqual(['drw_1']);
  });

  it('keeps underscores inside words and asterisks in expressions', () => {
    const [block] = markdownToBlocks('Use max_connections and 2 * 3 * 4');
    expect(block?.content).toEqual([
      { type: 'text', text: 'Use max_connections and 2 * 3 * 4', styles: {} },
    ]);
  });

  it('makes nothing that the editor could not open', () => {
    const parsed = markdownToBlocks('**`GET`** and [`docs`](https://redis.io) and **a `b` c**');
    expect(unknownContent(parsed)).toEqual([]);
    expect(documentToPlainText(parsed)).toBe('GET and docs and a b c');
  });
});

describe('what is written as Markdown', () => {
  const inline = (text: string, styles = {}) => ({ type: 'text' as const, text, styles });
  const block = (type: string, text: string, children: DocBlock[] = [], props = {}): DocBlock => ({
    id: '',
    type,
    props,
    content: text ? [inline(text)] : [],
    children,
  });
  const code = (text: string) => block('codeBlock', text, [], { language: 'bash' });
  const point = (text: string, ...children: DocBlock[]) => block('bulletListItem', text, children);
  const step = (text: string, ...children: DocBlock[]) => block('numberedListItem', text, children);

  it.each<[string, DocBlock[]]>([
    ['code with empty lines', [code('\na\n\n\n\n  b\n\n'), block('paragraph', 'After')]],
    ['code that contains Markdown', [code('```sql\nSELECT 1\n```\n# Title')]],
    [
      'backticks in code within text',
      [{ ...block('paragraph', ''), content: [inline('a `b` ``c``', { code: true })] }],
    ],
    [
      'spaces around code within text',
      [{ ...block('paragraph', ''), content: [inline(' a ', { code: true })] }],
    ],
    ['code in a list', [point('Outer', point('Inner', code('a\n\n\nb')), point('Next'))]],
    [
      'other blocks in a list',
      [
        step('Fork', block('paragraph', 'It copies the memory.'), point('Fast')),
        step('Write', block('quote', 'Slow'), block('heading', 'Disk', [], { level: 2 })),
        step('Rename', block('divider', ''), block('image', '', [], { url: '/a.png' })),
      ],
    ],
    [
      'a list with more than nine points',
      'abcdefghijk'.split('').map((name) => step(name, step(name))),
    ],
    [
      'a list that goes on after something else',
      [step('a'), code('b'), { ...step('c'), props: { start: 2 } }],
    ],
    ['points without text', [point('a', point('')), point('', point('b')), step('')]],
    [
      'text that looks like Markdown',
      [
        '1. First',
        '2) Second',
        '# 1',
        '- 1',
        '> 1',
        '---',
        '`a`',
        '*a* **b** ~~c~~',
        '[a](b)',
        'C:\\*',
      ].flatMap((text) => [block('paragraph', text), point(text)]),
    ],
    ['a heading that ends with a sign', [block('heading', 'C#'), block('heading', 'Number #')]],
    [
      'bold and italic at once',
      [{ ...block('paragraph', ''), content: [inline('a*b', { bold: true, italic: true })] }],
    ],
    [
      'an address with parentheses',
      [
        {
          ...block('paragraph', ''),
          content: [
            { type: 'link', href: 'https://a.b/Redis_(software)', content: [inline('a [1]')] },
          ],
        },
      ],
    ],
  ])('says the same when it is read again: %s', (_, blocks) => {
    const again = markdownToBlocks(blocksToMarkdown(blocks));
    expect(documentToPlainText(again)).toBe(documentToPlainText(blocks));
    expect(fitsMarkdown(blocks)).toBe(true);
  });

  it('never joins a block with the one that it is nested below', () => {
    const nested = (type: string) => [block(type, 'Outer', [block('paragraph', 'Inner')])];
    expect(blocksToMarkdown(nested('bulletListItem'))).toBe('- Outer\n\n  Inner\n');
    expect(blocksToMarkdown(nested('paragraph'))).toBe('Outer\n\nInner\n');
    expect(fitsMarkdown(nested('paragraph'))).toBe(false);
  });

  it('looks as if somebody had written it by hand', () => {
    const image = (props: DocBlock['props']) => block('image', '', [], props);
    expect(
      blocksToMarkdown([
        block('paragraph', 'Steps'),
        block('numberedListItem', 'c', [point('Inner')], { start: 3 }),
        step('d'),
        block('paragraph', 'And'),
        step('a'),
        step('b'),
        image({ url: '/a.png' }),
        image({ url: '/b.png', name: 'b.png' }),
        block('file', '', [], { url: '/c.pdf' }),
        block('drawing', '', [], { drawingId: 'drw_1' }),
        {
          ...block('paragraph', ''),
          content: [inline('one'), inline(' ', { bold: true }), inline('two', { bold: true })],
        },
      ]),
    ).toBe(`Steps

3. c
   - Inner
4. d

And

1. a
2. b

![](/a.png)

![b.png](/b.png)

[file](/c.pdf)

![](drawing:drw_1)

one **two**
`);
  });

  it('keeps a line break within the point of a list', () => {
    expect(blocksToMarkdown([point('One\nTwo'), point('Three')])).toBe('- One\n  Two\n- Three\n');
  });
});

describe('Markdown that somebody else has written', () => {
  const outline = (blocks: readonly DocBlock[]): unknown[] =>
    blocks.map(({ type, children, ...block }) => {
      const words = documentToPlainText([{ ...block, type, children: [] }]);
      return children.length > 0 ? [type, words, outline(children)] : [type, words];
    });

  it('keeps together what belongs to a step', () => {
    const steps = `1. Fork

   It copies
   the memory.

   \`\`\`bash
   redis-cli BGSAVE
   \`\`\`
2. Write
   to the disk

Done`;
    expect(outline(markdownToBlocks(steps))).toEqual([
      [
        'numberedListItem',
        'Fork',
        [
          ['paragraph', 'It copies the memory.'],
          ['codeBlock', 'redis-cli BGSAVE'],
        ],
      ],
      ['numberedListItem', 'Write to the disk'],
      ['paragraph', 'Done'],
    ]);
  });

  it('is no list because of a number at the end of a sentence', () => {
    expect(outline(markdownToBlocks('The limit is\n5.\n\n- It is\n  5.'))).toEqual([
      ['paragraph', 'The limit is 5.'],
      ['bulletListItem', 'It is 5.'],
    ]);
  });

  it('leaves text behind code where it is', () => {
    expect(outline(markdownToBlocks('- Copy\n  ```\n  cp a b\n  ```\n  and check it'))).toEqual([
      [
        'bulletListItem',
        'Copy',
        [
          ['codeBlock', 'cp a b'],
          ['paragraph', 'and check it'],
        ],
      ],
    ]);
  });

  it('has a table only where the first line is a row, also within a list', () => {
    expect(
      outline(
        markdownToBlocks('Redis\n---\n- Modes\n\n  | A |\n  | -- |\n  | B |\n  | C |\n\nEnd'),
      ),
    ).toEqual([
      ['paragraph', 'Redis'],
      ['divider', ''],
      ['bulletListItem', 'Modes', [['table', 'A\nB\nC']]],
      ['paragraph', 'End'],
    ]);
  });

  it('can have formatting within formatting', () => {
    const [block] = markdownToBlocks('~~a ***b*** **c** *d*~~');
    expect(block?.content).toEqual([
      { type: 'text', text: 'a ', styles: { strike: true } },
      { type: 'text', text: 'b', styles: { strike: true, bold: true, italic: true } },
      { type: 'text', text: ' ', styles: { strike: true } },
      { type: 'text', text: 'c', styles: { strike: true, bold: true } },
      { type: 'text', text: ' ', styles: { strike: true } },
      { type: 'text', text: 'd', styles: { strike: true, italic: true } },
    ]);
  });

  it('counts from the first number of a list', () => {
    const numbers = markdownToBlocks('3. c\n3. d').map(({ props }) => props.start);
    expect(numbers).toEqual([3, undefined]);
  });
});

it('reads what is around a block of a kind that nobody knows', () => {
  const [before, after] = markdownToBlocks('Before\n\nAfter');
  const mystery = { ...before!, type: 'mystery', content: { nodes: [1] } } as unknown as DocBlock;
  const blocks = [before!, mystery, after!];
  expect(documentToPlainText(blocks)).toBe('Before\nAfter');
  expect(blocksToMarkdown(blocks)).toBe('Before\n\nAfter\n');
  expect(unknownContent(blocks)).toEqual(['mystery']);
});

describe('what Markdown can express', () => {
  const paragraph = (styles: object, props = {}): DocBlock => ({
    id: 'b1',
    type: 'paragraph',
    props,
    content: [{ type: 'text', text: 'Words', styles }],
    children: [],
  });

  it('is what Markdown was made from, whatever the editor has added to it', () => {
    expect(fitsMarkdown(markdownToBlocks(SAMPLE))).toBe(true);
    const words = (text: string) => ({ type: 'text' as const, text, styles: { bold: true } });
    const written: DocBlock = {
      ...paragraph({}, { textColor: 'default', textAlignment: 'left' }),
      content: [words('Two '), words('pieces')],
    };
    expect(fitsMarkdown([written, { ...paragraph({}), content: [] }])).toBe(true);
  });

  it.each([
    ['a color', paragraph({ textColor: 'red' })],
    ['underlined text', paragraph({ underline: true })],
    [
      'a color in the middle of a line',
      {
        ...paragraph({}),
        content: ['a', 'b', 'c'].map((text) => ({
          type: 'text',
          text,
          styles: text === 'b' ? { textColor: 'red' } : {},
        })),
      },
    ],
    ['an alignment', paragraph({}, { textAlignment: 'center' })],
    ['a line break', { ...paragraph({}), content: [{ type: 'text', text: 'a\nb', styles: {} }] }],
    ['a colored heading', { ...paragraph({}, { textColor: 'red' }), type: 'heading' }],
    [
      'the width of an image',
      { ...paragraph({}, { url: '/a.png', previewWidth: 9 }), type: 'image' },
    ],
    ['a kind of block that nobody knows', { ...paragraph({}), type: 'mystery' }],
    [
      'a kind with content of its own',
      { ...paragraph({}), type: 'mystery', content: { nodes: 2 } },
    ],
    ['a kind of text that nobody knows', { ...paragraph({}), content: [{ type: 'mystery' }] }],
    ['something nested', { ...paragraph({}), children: [paragraph({ textColor: 'red' })] }],
  ])('is not %s', (_, block) => {
    expect(fitsMarkdown([block as DocBlock])).toBe(false);
  });
});

describe('replacing a document by Markdown', () => {
  const colored: DocBlock = {
    id: 'colored',
    type: 'paragraph',
    props: { textColor: 'red' },
    content: [{ type: 'text', text: 'Important', styles: {} }],
    children: [],
  };
  const before = [...markdownToBlocks('# Title\n\nFirst\n\nSecond', 'old'), colored];

  it('leaves alone what is still there', () => {
    const { blocks, endangered } = replaceWithMarkdown(
      before,
      '# Title\n\nNew\n\nSecond\n\nImportant',
      'new',
    );
    expect(blocks.map(({ id }) => id)).toEqual(['old0', 'new1', 'old2', 'colored']);
    expect(blocks.at(-1)).toBe(colored);
    expect(endangered).toEqual([]);
  });

  it('says which formatting it would destroy', () => {
    expect(replaceWithMarkdown(before, 'Important!', 'new').endangered).toEqual([colored]);
  });

  it('never uses a block twice', () => {
    const { blocks } = replaceWithMarkdown(before, 'First\n\nFirst', 'new');
    expect(blocks.map(({ id }) => id)).toEqual(['old1', 'new1']);
  });
});

describe('plain text', () => {
  it('contains the text of nested blocks, tables and captions', () => {
    const text = documentToPlainText(markdownToBlocks(SAMPLE));
    expect(text).toContain('may lose minutes');
    expect(text).toContain('RDB | minutes');
    expect(text).toContain('Slots');
    expect(text).not.toContain('**');
  });

  it('knows an empty document', () => {
    expect(isEmptyDocument([])).toBe(true);
    expect(
      isEmptyDocument([{ id: '1', type: 'paragraph', props: {}, content: [], children: [] }]),
    ).toBe(true);
    expect(isEmptyDocument(markdownToBlocks('x'))).toBe(false);
    expect(isEmptyDocument(markdownToBlocks('---'))).toBe(false);
    const [line, text] = markdownToBlocks('x\n\ny');
    expect(isEmptyDocument([{ ...line!, content: [], children: [text!] }])).toBe(false);
  });
});

it('takes over a plain text exactly as it was typed', () => {
  const typed = 'Users can\n# book\n\n- 2 * 3 * 4';
  const blocks = linesToBlocks(typed);
  expect(blocks.map(({ type }) => type)).toEqual(Array(4).fill('paragraph'));
  expect(blocks.map((block) => documentToPlainText([block])).join('\n')).toBe(typed);
});
