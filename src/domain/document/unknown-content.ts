import type { DocBlock, DocInline } from '../entities/document';
import { cellContent, inlineContent, isTable } from './plain-text';
import { BLOCK_KINDS, INLINE_KINDS, PART_FIELDS, propertiesOf, TEXT_STYLES } from './vocabulary';

/**
 * Names everything in a document that the editor does not know: kinds of blocks, of content within
 * text, and of formatting, also together with code, which it only knows on its own or with a note, and properties.
 * The editor would fail to open such a document, or leave out that part and save the rest.
 */
export function unknownContent(blocks: readonly DocBlock[]): string[] {
  const unknown = new Set<string>();
  const check = (known: readonly string[], kind: string) => {
    if (!known.includes(kind)) unknown.add(kind);
  };
  const checkFields = (known: readonly string[], part: object) => {
    for (const [name, value] of Object.entries(part)) if (value !== undefined) check(known, name);
  };
  const visitText = (items: readonly DocInline[], isLink = false) => {
    for (const item of items) {
      check(INLINE_KINDS, item.type);
      if (Object.hasOwn(PART_FIELDS, item.type)) checkFields(PART_FIELDS[item.type], item);
      if (item.type === 'text') {
        for (const style of Object.keys(item.styles)) check(Object.keys(TEXT_STYLES), style);
        if (!item.styles.code) continue;
        const { note: _, ...look } = item.styles;
        if (Object.values(look).filter(Boolean).length > 1) {
          unknown.add('code with other formatting');
        }
        if (isLink) unknown.add('code in a link');
      } else if (item.content) visitText(item.content, item.type === 'link');
    }
  };
  const visit = (block: DocBlock) => {
    const { type, props, content, children } = block;
    check(Object.keys(BLOCK_KINDS), type);
    checkFields(PART_FIELDS.block, block);
    if (Object.hasOwn(BLOCK_KINDS, type))
      checkFields(Object.keys(propertiesOf(BLOCK_KINDS[type]!)), props);
    if (isTable(content)) {
      checkFields(PART_FIELDS.table, content);
      for (const row of content.rows) {
        checkFields(PART_FIELDS.row, row);
        for (const cell of row.cells) {
          if (!Array.isArray(cell)) {
            checkFields(PART_FIELDS.cell, cell);
            checkFields(PART_FIELDS.cellProps, cell.props ?? {});
          }
          visitText(cellContent(cell));
        }
      }
    } else visitText(inlineContent(block));
    children.forEach(visit);
  };
  blocks.forEach(visit);
  return [...unknown];
}
