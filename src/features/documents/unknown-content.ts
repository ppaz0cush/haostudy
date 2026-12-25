import { cellContent, isTable, type DocBlock, type DocInline } from '@/domain';
import { schema } from './editor-schema';

/**
 * Names everything in a document that the editor does not know: kinds of blocks, of content within
 * text, and of formatting. The editor would fail to open such a document, or leave out that part and
 * save the rest.
 */
export function unknownContent(blocks: readonly DocBlock[]): string[] {
  const unknown = new Set<string>();
  const check = (known: object, kind: string) => {
    if (!Object.hasOwn(known, kind)) unknown.add(kind);
  };
  const visitText = (items: readonly DocInline[]) => {
    for (const item of items) {
      check(schema.inlineContentSpecs, item.type);
      if (item.type === 'text') {
        for (const style of Object.keys(item.styles)) check(schema.styleSpecs, style);
      } else if (item.content) visitText(item.content);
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
