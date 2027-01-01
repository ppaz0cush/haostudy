import type { Id } from '@/domain';

/** The kinds of content that other records refer to by their id, and how these begin. */
const PREFIXES = {
  document: 'doc',
  drawing: 'drw',
  file: 'att',
};

/**
 * All ids of these kinds in the text of some records. Unlike a query, this also works with records that
 * are damaged or of another version, so that nothing is deleted that somebody may still need.
 */
export const idsIn = (kinds: readonly (keyof typeof PREFIXES)[], records: unknown): Set<Id> =>
  new Set(
    JSON.stringify(records).match(
      new RegExp(`\\b(?:${kinds.map((kind) => PREFIXES[kind]).join('|')})_[\\w-]+`, 'g'),
    ),
  );
