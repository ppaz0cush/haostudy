import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { cellContent, inlineContent, isTable } from '../document/plain-text';

/** What an address of the Wiki leads to. Within the Wiki, addresses have no “/wiki” in front. */
export type WikiLink = { type: 'article'; id: Id; blockId?: Id } | { type: 'note'; id: Id };

export function wikiLink(href: string): WikiLink | null {
  const [, type, id, , hash] =
    /^(?:https?:\/\/[^/]+)?(?:\/wiki)?\/(articles|notes)\/([\w-]+)(\?[^#]*)?(?:#(.*))?$/.exec(
      href,
    ) ?? [];
  if (!id) return null;
  if (type === 'notes') return { type: 'note', id };
  return { type: 'article', id, ...(hash && { blockId: decodeURIComponent(hash) }) };
}

/** The articles that a text links to, each with the block of the link. */
export const articleLinksIn = (blocks: readonly DocBlock[]): { id: Id; blockId: Id }[] =>
  blocks.flatMap((block) => {
    const content = isTable(block.content)
      ? block.content.rows.flatMap(({ cells }) => cells.flatMap(cellContent))
      : inlineContent(block);
    const own = content.flatMap((item) => {
      const link = 'href' in item ? wikiLink(item.href) : null;
      return link?.type === 'article' ? [{ id: link.id, blockId: block.id }] : [];
    });
    return [...own, ...articleLinksIn(block.children)];
  });

export const DIAGRAM_BLOCK = 'diagram';

/** The diagrams that a text shows. */
export const diagramIdsIn = (blocks: readonly DocBlock[]): Id[] =>
  blocks.flatMap((block) => [
    ...(block.type === DIAGRAM_BLOCK && block.props.diagramId
      ? [String(block.props.diagramId)]
      : []),
    ...diagramIdsIn(block.children),
  ]);

/** The same text with other diagrams in it. */
export const withDiagrams = (
  blocks: readonly DocBlock[],
  diagrams: ReadonlyMap<Id, Id>,
): DocBlock[] =>
  blocks.map((block) => {
    const diagramId =
      block.type === DIAGRAM_BLOCK ? diagrams.get(String(block.props.diagramId)) : undefined;
    return {
      ...block,
      props: diagramId ? { ...block.props, diagramId } : block.props,
      children: withDiagrams(block.children, diagrams),
    };
  });
