import { describe, expect, it } from 'vitest';
import type { DocBlock } from '../entities';
import {
  blocksToMarkdown,
  documentToPlainText,
  fitsMarkdown,
  isEmptyDocument,
  markdownToBlocks,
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
    ['an alignment', paragraph({}, { textAlignment: 'center' })],
    ['a line break', { ...paragraph({}), content: [{ type: 'text', text: 'a\nb', styles: {} }] }],
    ['a small heading', { ...paragraph({}, { level: 4 }), type: 'heading' }],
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
  });
});
