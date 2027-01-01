import type { Id } from '../entities/common';
import type { DocBlock, DocInline } from '../entities/document';
import { SPACES, splitPath, type Space } from '../spaces';
import { readNote } from '../notes/note';
import { cellContent, inlineContent, isTable, notesOf } from './plain-text';

/** A concept or question that a text links to. */
export interface LinkedItem {
  type: 'concept' | 'question';
  id: Id;
}

/** In front of a path of this app, in an address that somebody has copied: the website and the workspace. Both can be missing. */
const BEFORE_PATH = String.raw`(?:https?:\/\/[^/"]+)?(?:\/(?:${SPACES.join('|')}))?`;
const ITEM = new RegExp(String.raw`^${BEFORE_PATH}\/(concept|question)s\/([\w-]+)(?:[?#].*)?$`);
const LINK_IN_JSON = new RegExp(
  String.raw`"(${BEFORE_PATH}\/(?:concept|question)s\/[\w-]+(?:[?#][^"]*)?)"`,
  'g',
);

/**
 * What a link leads to, if that is a concept or question of this app. `routes` in `src/navigation` builds these addresses. A
 * link can also have the address that somebody has copied, with that of the website and of the workspace, or lead to a passage of the text.
 */
export function linkedItem(href: string): LinkedItem | null {
  const [, type, id] = ITEM.exec(href) ?? [];
  return id ? { type: type as LinkedItem['type'], id } : null;
}

const CONCEPT = new RegExp(
  String.raw`^${BEFORE_PATH}\/(?:concept|question|board|template)s\/([\w-]+)(?:[?#].*)?$`,
);

/**
 * The concept that an address means in Tech and Life. A question, a board and a template have become one with the same id there, and what was stored before still leads to them.
 * So neither the path nor the id says what it was.
 */
export const conceptOfLink = (href: string): Id | null => CONCEPT.exec(href)?.[1] ?? null;

/**
 * The concepts and questions that something drawn leads to, each of them once. Takes the drawing as JSON, because only its
 * engine knows where a link stands in it. An address among other words is none.
 */
export function linksInDrawing(json: string): LinkedItem[] {
  const found = [...json.matchAll(LINK_IN_JSON)].flatMap(([, href]) => linkedItem(href!) ?? []);
  return [...new Map(found.map((item) => [item.id, item])).values()];
}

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

/** All links of a text to concepts and questions, in their order, with the block that each of them is in. Those in notes follow the others of their block. */
export const linksIn = (blocks: readonly DocBlock[]): (LinkedItem & { blockId: Id })[] =>
  blocks.flatMap((block) => [
    ...[...hrefsOf(block), ...hrefsInNotes(block)]
      .flatMap((href) => linkedItem(href) ?? [])
      .map((item) => ({ ...item, blockId: block.id })),
    ...linksIn(block.children),
  ]);

/** The part of a whole address before /main. Another website can have /main as well, so an id of this app has to follow. */
const WEBSITE_OF_MAIN =
  /^https?:\/\/[^/]+(?=\/main\/(?:[^#]*(?:[/:=]|%3A))?(?:cpt|qst|atm|brd|top|sub|viw|tpl|rlt)_\w)/;

/**
 * A link as the texts and drawings of a workspace have it: without /main, as all of them were stored before the main workspace had an address. So one form of a
 * link is enough for everything that reads them, and the version from before understands what was written since.
 */
export function storedLink(href: string, writtenIn: Space): string {
  const [website = ''] = WEBSITE_OF_MAIN.exec(href) ?? [];
  const { space, inside } = splitPath(href.slice(website.length));
  // Without a website, "/concepts/cpt_1" means the workspace in which it is written. So in the others, only /main says that it leads out of them.
  return space === 'main' && (website || writtenIn === 'main') ? website + inside : href;
}

const isAsStored = (block: DocBlock, writtenIn: Space): boolean =>
  hrefsOf(block).every((href) => storedLink(href, writtenIn) === href) &&
  block.children.every((child) => isAsStored(child, writtenIn));

const inLine = (content: readonly DocInline[], writtenIn: Space): DocInline[] =>
  content.map((item) =>
    'href' in item ? { ...item, href: storedLink(item.href, writtenIn) } : item,
  );

/**
 * A text whose links are as they are stored. What the user reads stays as he has written it, also when it is an address. A block without such a link is the
 * same object as before, so that comparing two states of a long text takes no time.
 */
export const withStoredLinks = (blocks: readonly DocBlock[], writtenIn: Space): DocBlock[] =>
  blocks.map((block) => {
    if (isAsStored(block, writtenIn)) return block;
    const { content } = block;
    return {
      ...block,
      content: isTable(content)
        ? {
            ...content,
            rows: content.rows.map(({ cells, ...row }) => ({
              ...row,
              cells: cells.map((cell) =>
                Array.isArray(cell)
                  ? inLine(cell, writtenIn)
                  : { ...cell, content: inLine(cell.content, writtenIn) },
              ),
            })),
          }
        : content && inLine(content, writtenIn),
      children: withStoredLinks(block.children, writtenIn),
    };
  });
