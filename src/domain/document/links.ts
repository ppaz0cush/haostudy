import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { cellContent, inlineContent, isTable } from './plain-text';

/** A concept or question that a text links to. */
export interface LinkedItem {
  type: 'concept' | 'question';
  id: Id;
}

/**
 * What a link leads to, if that is a concept or question of this app. `routes` in `src/navigation` builds these addresses. A
 * link can also have the whole address that somebody has copied, in Draft with its path, or lead to a passage of the text.
 */
export function linkedItem(href: string): LinkedItem | null {
  const address = /^(?:https?:\/\/[^/]+)?(?:\/draft)?\/(concept|question)s\/([\w-]+)(?:[?#].*)?$/;
  const [, type, id] = address.exec(href) ?? [];
  return id ? { type: type as LinkedItem['type'], id } : null;
}

const LINK_IN_JSON =
  /"((?:https?:\/\/[^"/]+)?(?:\/draft)?\/(?:concept|question)s\/[\w-]+(?:[?#][^"]*)?)"/g;

/**
 * The concepts and questions that something drawn leads to, each of them once. Takes the drawing as JSON, because only its
 * engine knows where a link stands in it. An address among other words is none.
 */
export function linksInDrawing(json: string): LinkedItem[] {
  const found = [...json.matchAll(LINK_IN_JSON)].flatMap(([, href]) => linkedItem(href!) ?? []);
  return [...new Map(found.map((item) => [item.id, item])).values()];
}

/** All links of a text to concepts and questions, in their order, with the block that each of them is in. */
export function linksIn(blocks: readonly DocBlock[]): (LinkedItem & { blockId: Id })[] {
  return blocks.flatMap((block) => {
    const content = isTable(block.content)
      ? block.content.rows.flatMap(({ cells }) => cells.flatMap(cellContent))
      : inlineContent(block);
    const own = content.flatMap((item) => {
      const target = 'href' in item ? linkedItem(item.href) : null;
      return target ? [{ ...target, blockId: block.id }] : [];
    });
    return [...own, ...linksIn(block.children)];
  });
}
