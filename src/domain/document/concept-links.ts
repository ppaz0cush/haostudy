import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { conceptOfLink } from './links';

/**
 * Where the links in a note lead. It is Markdown, with `[words](address)` or only an address that somebody has copied. What follows a question mark or a number sign in it does not
 * matter here.
 */
const addressesInNote = (note: string): string[] =>
  ` ${note}`
    .split(/\]\(|(?=https?:\/\/)/)
    .slice(1)
    .map((rest) => /^[\w\-./:%]*/.exec(rest)![0].replace(/[.:]+$/, ''));

/**
 * Every address in something that is stored: in a property with this name, wherever it stands, and in the links of notes. So a new kind of block or node needs nothing here. The
 * server asks its database the same (`server/uses/links.ts`).
 */
function addressesIn(value: unknown, name: 'href' | 'link'): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => addressesIn(item, name));
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]: [string, unknown]) => {
    if (typeof inner !== 'string') return addressesIn(inner, name);
    if (key === name) return [inner];
    return key === 'note' ? addressesInNote(inner) : [];
  });
}

const conceptsAt = (addresses: readonly string[]): Id[] => [
  ...new Set(addresses.flatMap((address) => conceptOfLink(address) ?? [])),
];

/** The concepts to which a page leads in Tech and Life, in their order, each of them once for a block: by links in its words and notes, and by what a block has as `href`. */
export const conceptLinksIn = (
  blocks: readonly DocBlock[],
): { conceptId: Id; blockId: Id }[] =>
  blocks.flatMap(({ children, ...block }) => [
    ...conceptsAt(addressesIn(block, 'href')).map((conceptId) => ({ conceptId, blockId: block.id })),
    ...conceptLinksIn(children),
  ]);

/** The same of something drawn, whatever draws it. Takes its content, or several versions of it. */
export const conceptsOnDrawing = (content: unknown): Id[] =>
  conceptsAt(addressesIn(content, 'link'));
