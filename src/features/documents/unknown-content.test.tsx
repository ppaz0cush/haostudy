import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vitest';
import type { DocBlock, DocInline } from '@/domain';
import { schema, toEditor } from './editor-schema';
import { unknownContent } from './unknown-content';

const text = (styles = {}) => ({ type: 'text', text: 'Words', styles });
const link = (styles = {}) => ({ type: 'link', href: '/', content: [text(styles)] });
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
      block('paragraph', [link({ inLink: true })]),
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
    const styles = { bold: true, textColor: 'red', backgroundColor: 'blue' };
    expect(
      unknownContent([
        block('paragraph', [text(styles), text({ code: true }), link(styles)]),
        block('drawing'),
        block('divider'),
        table({ type: 'tableCell', content: [link(styles)] }),
      ]),
    ).toEqual([]);
  });

  it('includes code with other formatting and code in a link', () => {
    const names = ['code with other formatting', 'code in a link'];
    const colored = text({ code: true, textColor: 'red' });
    expect(unknownContent([block('paragraph', [colored, link({ code: true })])])).toEqual(names);
  });

  /** The editor itself decides, so that an update of it cannot make this list wrong unnoticed. */
  it('is exactly the formatting that the editor refuses', () => {
    const opens = (blocks: DocBlock[]) => {
      try {
        return !!BlockNoteEditor.create({ schema, initialContent: toEditor(blocks) });
      } catch {
        return false;
      }
    };
    const kinds = Object.keys(schema.styleSpecs);
    const value = (kind: string) => (kind.endsWith('Color') ? 'red' : true);
    for (const kind of kinds) {
      for (const other of kinds) {
        const styles = { [kind]: value(kind), [other]: value(other) };
        for (const content of [text(styles), link(styles)]) {
          const document = [block('paragraph', [content])];
          const isKnown = unknownContent(document).length === 0;
          expect(isKnown, `${content.type}: ${kind}, ${other}`).toBe(opens(document));
        }
      }
    }
  });
});
