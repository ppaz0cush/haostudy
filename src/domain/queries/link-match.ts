/**
 * How a filter compares the links of a record, such as its topics, with those that were chosen: it has any of them, none
 * of them, or it has no links at all (`empty`) or some (`filled`), whatever was chosen.
 */
export const LINK_MATCHES = ['any', 'none', 'empty', 'filled'] as const;
export type LinkMatch = (typeof LINK_MATCHES)[number];
