import { cellContent, isTable, type DocBlock, type DocInline } from '@/domain';
import { schema } from './editor-schema';

/**
 * Names everything in a document that the editor does not know: kinds of blocks, of content within
 * text, and of formatting, also together with code, which it only knows on its own. The editor
 * would fail to open such a document, or leave out that part and save the rest.
 */
export function unknownContent(blocks: readonly DocBlock[]): string[] {
  const unknown = new Set<string>();
  const check = (known: object, kind: string) => {
    if (!Object.hasOwn(known, kind)) unknown.add(kind);
  };
  const visitText = (items: readonly DocInline[], isLink = false) => {
    for (const item of items) {
      check(schema.inlineContentSpecs, item.type);
      if (item.type === 'text') {
        for (const style of Object.keys(item.styles)) check(schema.styleSpecs, style);
        if (!item.styles.code) continue;
        if (Object.values(item.styles).filter(Boolean).length > 1) {
          unknown.add('code with other formatting');
        }
        if (isLink) unknown.add('code in a link');
      } else if (item.content) visitText(item.content, item.type === 'link');
    }
  };
  const visit = ({ type, content, children }: DocBlock) => {
    check(schema.blockSpecs, type);
    if (isTable(content)) {
      for (const { cells } of content.rows) cells.forEach((cell) => visitText(cellContent(cell)));
    } else if (content) visitText(content);
    children.forEach(visit);
  };
  blocks.forEach(visit);
  return [...unknown];
}
