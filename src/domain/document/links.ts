import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { SPACES } from '../spaces';
import { readNote } from '../notes/note';
import { cellContent, inlineContent, isTable, notesOf } from './plain-text';

/** In front of a path of this app, in an address that somebody has copied: the website and the workspace. Both can be missing. */
const BEFORE_PATH = String.raw`(?:https?:\/\/[^/"]+)?(?:\/(?:${SPACES.join('|')}))?`;
const CONCEPT = new RegExp(String.raw`^${BEFORE_PATH}\/concepts\/([\w-]+)(?:[?#].*)?$`);
const LINK_IN_JSON = new RegExp(
  String.raw`"(${BEFORE_PATH}\/concepts\/[\w-]+(?:[?#][^"]*)?)"`,
  'g',
);

/**
 * The concept that a link leads to, if it leads to one. `routes` in `src/navigation` builds these addresses. A link can also have the address that somebody has copied, with that
 * of the website and of the workspace, or lead to a passage of the page.
 */
export const conceptOfLink = (href: string): Id | null => CONCEPT.exec(href)?.[1] ?? null;

/**
 * The concepts that something drawn leads to, each of them once. Takes the drawing as JSON, because only its engine knows where a link stands in it. An address among other
 * words is none.
 */
export const linksInDrawing = (json: string): Id[] => [
  ...new Set(
    [...json.matchAll(LINK_IN_JSON)].flatMap(([, href]) => conceptOfLink(href!) ?? []),
  ),
];

/** Where the links in a block itself lead to, without those of the blocks inside of it. */
const hrefsOf = (block: DocBlock): string[] => {
  const content = isTable(block.content)
    ? block.content.rows.flatMap(({ cells }) => cells.flatMap(cellContent))
    : inlineContent(block);
  return content.flatMap((item) => ('href' in item ? [item.href] : []));
};

/** Where the links in the notes of a block lead to. */
const hrefsInNotes = (block: DocBlock): string[] =>
  notesOf(block).flatMap((note) =>
    readNote(note).flatMap(({ content }) =>
      content.flatMap((item) => ('href' in item ? [item.href] : [])),
    ),
  );

/** All links of a text to concepts, in their order, with the block that each of them is in. Those in notes follow the others of their block. */
export const linksIn = (blocks: readonly DocBlock[]): { conceptId: Id; blockId: Id }[] =>
  blocks.flatMap((block) => [
    ...[...hrefsOf(block), ...hrefsInNotes(block)]
      .flatMap((href) => conceptOfLink(href) ?? [])
      .map((conceptId) => ({ conceptId, blockId: block.id })),
    ...linksIn(block.children),
  ]);
