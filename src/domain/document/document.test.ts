import { describe, expect, it } from 'vitest';
import { blocksToMarkdown, documentToPlainText, isEmptyDocument, markdownToBlocks } from '.';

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
