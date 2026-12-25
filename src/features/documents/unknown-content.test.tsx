import { describe, expect, it } from 'vitest';
import type { DocBlock, DocInline } from '@/domain';
import { unknownContent } from './unknown-content';

const text = (styles = {}) => ({ type: 'text', text: 'Words', styles });
const block = (type: string, content?: unknown, children: DocBlock[] = []): DocBlock => ({
  id: type,
  type,
  props: {},
  content: content as DocInline[],
  children,
});
const table = (cell: unknown) =>
  block('table', { type: 'tableContent', rows: [{ cells: [cell] }] });

describe('what the editor does not know', () => {
  it('is found wherever it can be', () => {
    const mention = { type: 'mention', content: [text({ inMention: true })] };
    const document = [
      block('paragraph', [text()], [block('quote', [text()], [block('nested')])]),
      // Every object has a property with this name.
      block('constructor'),
      block('paragraph', [{ type: 'link', href: '/', content: [text({ inLink: true })] }]),
      block('paragraph', [mention]),
      table({ type: 'tableCell', content: [text({ inCell: true })] }),
      table([text({ inPlainCell: true })]),
    ];
    const found = [
      'nested',
      'constructor',
      'inLink',
      'mention',
      'inMention',
      'inCell',
      'inPlainCell',
    ];
    expect(unknownContent(document)).toEqual(found);
  });

  it('is nothing in a document that it has written itself', () => {
    const styles = { bold: true, code: true, textColor: 'red', backgroundColor: 'blue' };
    const link = { type: 'link', href: '/', content: [text(styles)] };
    expect(
      unknownContent([
        block('paragraph', [text(styles), link]),
        block('drawing'),
        block('divider'),
        table({ type: 'tableCell', content: [link] }),
      ]),
    ).toEqual([]);
  });
});
