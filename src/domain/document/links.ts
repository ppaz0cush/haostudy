import type { Id } from '../entities/common';
import { SPACES } from '../spaces';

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
  ...new Set([...json.matchAll(LINK_IN_JSON)].flatMap(([, href]) => conceptOfLink(href!) ?? [])),
];
