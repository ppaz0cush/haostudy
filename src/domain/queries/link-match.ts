import type { Id } from '../entities/common';

/**
 * How a filter compares the links of a record, such as its topics, with those that were chosen: it has any of them, none
 * of them, or it has no links at all (`empty`) or some (`filled`), whatever was chosen.
 */
export const LINK_MATCHES = ['any', 'none', 'empty', 'filled'] as const;
export type LinkMatch = (typeof LINK_MATCHES)[number];

/** Without a choice, `any` and `none` leave everything as it is. */
export function matchLinks(
  chosen: readonly Id[],
  match: LinkMatch,
): (links: readonly Id[]) => boolean {
  if (match === 'empty') return (links) => links.length === 0;
  if (match === 'filled') return (links) => links.length > 0;
  if (chosen.length === 0) return () => true;
  const ids = new Set(chosen);
  const isWanted = match === 'any';
  return (links) => links.some((id) => ids.has(id)) === isWanted;
}

/** What a new record gets, so that it appears in the filtered list. */
export const linksToInherit = (chosen: readonly Id[], match: LinkMatch): readonly Id[] =>
  match === 'any' ? chosen : [];
