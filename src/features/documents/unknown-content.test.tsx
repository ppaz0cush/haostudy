import { BlockNoteEditor } from '@blocknote/core';
import { describe, expect, it } from 'vitest';
import {
  BLOCK_KINDS,
  fitsRule,
  INLINE_KINDS,
  PART_FIELDS,
  TEXT_STYLES,
  unknownContent,
  type DocBlock,
  type DocInline,
  type DocTable,
  type DocTableCell,
} from '@/domain';
import { fromEditor, schema, toEditor } from './editor-schema';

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

const savedByEditor = (blocks: DocBlock[]): DocBlock[] =>
  fromEditor(BlockNoteEditor.create({ schema, initialContent: toEditor(blocks) }).document);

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

  it('includes every property that the editor would leave out', () => {
    const extra = { extra: 'Something new' };
    const cell = { type: 'tableCell', content: [text()] };
    const rows = [{ cells: [cell] }];
    const documents = {
      block: { ...block('paragraph', [text()]), ...extra },
      props: { ...block('paragraph', [text()]), props: extra },
      nested: block('quote', [text()], [{ ...block('drawing'), props: extra }]),
      text: block('paragraph', [{ ...text(), ...extra }]),
      link: block('paragraph', [{ ...link(), ...extra }]),
      table: block('table', { type: 'tableContent', rows, ...extra }),
      row: block('table', { type: 'tableContent', rows: [{ cells: [cell], ...extra }] }),
      cell: table({ ...cell, ...extra }),
      cellProps: table({ ...cell, props: extra }),
    };
    for (const [place, document] of Object.entries(documents)) {
      expect(unknownContent([document]), place).toEqual(['extra']);
      expect(JSON.stringify(savedByEditor([document])), place).not.toContain('extra');
    }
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
    const [saved] = savedByEditor([table([text(), link()])]);
    const content = saved!.content as DocTable;
    const cell = content.rows[0]!.cells[0] as DocTableCell;
    const parts = { block: saved!, table: content, row: content.rows[0]!, cell };
    for (const [part, value] of Object.entries({ ...parts, cellProps: cell.props! })) {
      const known: readonly string[] = PART_FIELDS[part as keyof typeof PART_FIELDS];
      expect(Object.keys(value).toSorted(), part).toEqual(known.toSorted());
    }
    expect(unknownContent([saved!])).toEqual([]);
  });

  it('includes code with other formatting and code in a link', () => {
    const names = ['code with other formatting', 'code in a link'];
    const colored = text({ code: true, textColor: 'red' });
    expect(unknownContent([block('paragraph', [colored, link({ code: true })])])).toEqual(names);
  });

  it('is everything that the domain does not list', () => {
    const { blockSpecs, styleSpecs, inlineContentSpecs } = schema;
    // It is only within a diagram, whose parts are no blocks of the editor.
    const { boxNote: _, ...kinds } = Object.fromEntries(
      // For the others, src/app/plugged-in.test.tsx does the same.
      Object.entries(BLOCK_KINDS).filter(([, { isPluggedIn }]) => !isPluggedIn),
    );
    expect(Object.keys(kinds).toSorted()).toEqual(Object.keys(blockSpecs).toSorted());
    expect(Object.keys(TEXT_STYLES).toSorted()).toEqual(Object.keys(styleSpecs).toSorted());
    expect([...INLINE_KINDS].toSorted()).toEqual(Object.keys(inlineContentSpecs).toSorted());
    for (const [kind, { config }] of Object.entries(blockSpecs)) {
      const known = BLOCK_KINDS[kind]!;
      expect(known.content, kind).toBe(config.content);
      const ownNames = Object.keys(config.propSchema).filter((name) => name !== 'inside');
      expect(Object.keys(known.props).toSorted(), kind).toEqual(ownNames.toSorted());
      for (const [name, rule] of Object.entries<{ default?: unknown; values?: unknown }>(
        config.propSchema,
      )) {
        if (name === 'inside') continue;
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
