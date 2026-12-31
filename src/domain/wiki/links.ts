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
export const withNoteLinks = (scene: JsonValue, rename: (id: Id) => Id): JsonValue =>
  withSceneLinks(scene, (href) => {
    const link = wikiLink(href);
    return link?.type === 'note' ? `/notes/${rename(link.id)}` : href;
  });

/** An address within a copy: whatever it names is called differently there. */
export const renamedLink = (href: string, ids: ReadonlyMap<Id, Id>): string =>
  wikiLink(href) ? href.replace(/[\w-]+/g, (name) => ids.get(name) ?? name) : href;

/** What was drawn, with other links behind its boxes. */
export function withSceneLinks(scene: JsonValue, relink: (href: string) => string): JsonValue {
  if (Array.isArray(scene)) return scene.map((part: JsonValue) => withSceneLinks(part, relink));
  if (scene === null || typeof scene !== 'object') return scene;
  return Object.fromEntries(
    Object.entries(scene).map(([name, value]) => {
      if (name === 'link' && typeof value === 'string') return [name, relink(value)];
      return [name, withSceneLinks(value as JsonValue, relink)];
    }),
  );
}

/** A text whose links lead somewhere else. */
export const withTextLinks = (
  blocks: readonly DocBlock[],
  relink: (href: string) => string,
): DocBlock[] =>
  blocks.map((block) => ({
    ...block,
    ...(block.content && { content: relinked(block.content, relink) }),
    children: withTextLinks(block.children, relink),
  }));

/** Lines and tables alike. */
function relinked<T>(content: T, relink: (href: string) => string): T {
  if (Array.isArray(content)) return content.map((part) => relinked(part, relink)) as T;
  if (content === null || typeof content !== 'object') return content;
  return Object.fromEntries(
    Object.entries(content).map(([name, value]) => [
      name,
      name === 'href' && typeof value === 'string' ? relink(value) : relinked(value, relink),
    ]),
  ) as T;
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
