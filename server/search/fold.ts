import { normalizeText } from '@/domain';

/** Leaves alone the spaces that are single already: they are nearly all, and replacing them takes most of the time. */
export const withSingleSpaces = (text: string) =>
  normalizeText(text)
    .replace(/[^\S\n ]+/g, ' ')
    .replace(/ {2,}/g, ' ');

/**
 * A sign with the word after it. The usual letters are ruled out first, because looking at every letter of a text for what
 * is in front of it takes longer than everything else together.
 */
const AFTER_SIGN = /[^a-z0-9\s](?<![\p{L}\p{N}])[\p{L}\p{N}]+/gu;

/**
 * Every word that begins somewhere has a space in front of it, so that the database can tell the beginning of a word from
 * its middle. Those that follow a sign, such as "limit" in "rate-limit", are therefore added once more at the end.
 */
export function foldForSearch(text: string): string {
  const folded = ` ${withSingleSpaces(text).replace(/\n ?/g, '\n ')}`;
  const afterSigns = new Set(folded.match(AFTER_SIGN)?.map((found) => found.replace(/^./u, ' ')));
  return [folded, ...afterSigns].join('\n');
}
