import type { DocBlock, DocInline } from '../entities/document';
import { cellContent, inlineContent, isTable } from './plain-text';
import { BLOCK_KINDS, INLINE_KINDS, TEXT_STYLES } from './vocabulary';

/**
 * Names everything in a document that the editor does not know: kinds of blocks, of content within
 * text, and of formatting, also together with code, which it only knows on its own. The editor
 * would fail to open such a document, or leave out that part and save the rest.
 */
export function unknownContent(blocks: readonly DocBlock[]): string[] {
  const unknown = new Set<string>();
  const check = (known: readonly string[], kind: string) => {
    if (!known.includes(kind)) unknown.add(kind);
  };
  const visitText = (items: readonly DocInline[], isLink = false) => {
    for (const item of items) {
      check(INLINE_KINDS, item.type);
      if (item.type === 'text') {
        for (const style of Object.keys(item.styles)) check(Object.keys(TEXT_STYLES), style);
        if (!item.styles.code) continue;
        if (Object.values(item.styles).filter(Boolean).length > 1) {
          unknown.add('code with other formatting');
        }
        if (isLink) unknown.add('code in a link');
      } else if (item.content) visitText(item.content, item.type === 'link');
    }
  };
  const visit = (block: DocBlock) => {
    const { type, content, children } = block;
    check(Object.keys(BLOCK_KINDS), type);
    if (isTable(content)) {
      for (const { cells } of content.rows) cells.forEach((cell) => visitText(cellContent(cell)));
    } else visitText(inlineContent(block));
    children.forEach(visit);
  };
  blocks.forEach(visit);
  return [...unknown];
}
