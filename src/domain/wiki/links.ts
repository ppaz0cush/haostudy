import type { Id } from '../entities/common';
import type { JsonValue } from '../entities/drawing';
import type { DocBlock } from '../entities/document';
import { cellContent, inlineContent, isTable } from '../document/plain-text';

/** What an address of the Wiki leads to. Within the Wiki, addresses have no “/wiki” in front. */
export type WikiLink = { type: 'article'; id: Id; blockId?: Id } | { type: 'note'; id: Id };

export function wikiLink(href: string): WikiLink | null {
  // The beginning of the id tells it from an article of any other website.
  const [, articleId, noteId, hash] =
    /^(?:https?:\/\/[^/]+)?(?:\/wiki)?\/(?:articles\/(art_[\w-]+)|notes\/(not_[\w-]+))(?:\?[^#]*)?(?:#(.*))?$/.exec(
      href,
    ) ?? [];
  if (noteId) return { type: 'note', id: noteId };
  if (!articleId) return null;
  return { type: 'article', id: articleId, ...(hash && { blockId: decoded(hash) }) };
}

/** Somebody can have typed the address by hand. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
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

/** What was drawn, with other notes behind its boxes. Everything else stays as it is. */
export function withNoteLinks(scene: JsonValue, rename: (id: Id) => Id): JsonValue {
  if (Array.isArray(scene)) return scene.map((part: JsonValue) => withNoteLinks(part, rename));
  if (scene === null || typeof scene !== 'object') return scene;
  return Object.fromEntries(
    Object.entries(scene).map(([name, value]) => {
      const link = name === 'link' && typeof value === 'string' ? wikiLink(value) : null;
      if (link?.type === 'note') return [name, `/notes/${rename(link.id)}`];
      return [name, withNoteLinks(value as JsonValue, rename)];
    }),
  );
}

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
