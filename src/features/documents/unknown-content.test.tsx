import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vitest';
import {
  BLOCK_KINDS,
  fitsRule,
  INLINE_KINDS,
  TEXT_STYLES,
  unknownContent,
  type DocBlock,
  type DocInline,
} from '@/domain';
import { schema, toEditor } from './editor-schema';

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

  it('is everything that the domain does not list', () => {
    const { blockSpecs, styleSpecs, inlineContentSpecs } = schema;
    expect(Object.keys(BLOCK_KINDS).toSorted()).toEqual(Object.keys(blockSpecs).toSorted());
    expect(Object.keys(TEXT_STYLES).toSorted()).toEqual(Object.keys(styleSpecs).toSorted());
    expect([...INLINE_KINDS].toSorted()).toEqual(Object.keys(inlineContentSpecs).toSorted());
    for (const [kind, { config }] of Object.entries(blockSpecs)) {
      const known = BLOCK_KINDS[kind]!;
      expect(known.content, kind).toBe(config.content);
      expect(Object.keys(known.props).toSorted(), kind).toEqual(
        Object.keys(config.propSchema).toSorted(),
      );
      for (const [name, rule] of Object.entries<{ default?: unknown; values?: unknown }>(
        config.propSchema,
      )) {
        const expected = known.props[name]!;
        if (rule.values) expect(expected, `${kind}.${name}`).toEqual(rule.values);
        else if (rule.default !== undefined) expect(fitsRule(rule.default, expected)).toBe(true);
      }
    }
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
