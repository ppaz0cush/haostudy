import type { Id } from '@/domain';
import { IS_NEW } from '@/shared/config/space';

/** The kinds of content that other records refer to by their id, and how these begin. In Tech and Life, a concept that was a question, a board or a template has kept its id. */
const PREFIXES = {
  document: 'doc',
  drawing: 'drw',
  file: 'att',
  concept: IS_NEW ? 'cpt|qst|brd|tpl' : 'cpt',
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
