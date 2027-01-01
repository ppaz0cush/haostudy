import type { EntityState } from '@/data';
import { conceptCalled, foundAs, rankConcepts, type Id } from '@/domain';

/**
 * What the list behind “@” offers: a concept, or a new one with this title. “none” is not shown. It comes
 * first when nothing fits, so that Enter ends the line of somebody who writes “as @levelsio says”, and creates nothing.
 */
export type MentionOption =
  /** `otherName` is the one by which it was found. */
  | { type: 'concept'; id: Id; title: string; otherName?: string; hint?: string }
  | { type: 'new'; title: string }
  | { type: 'none' };

type Knowledge = Pick<EntityState, 'concepts' | 'topics'>;

const MAX_OPTIONS = 8;

/**
 * The text before “@” or “/” ends like the name in an e-mail address or like “and” in “and/or”, or with a backtick, which
 * begins code. In a language without spaces, a word may come first.
 */
export const continuesWord = (textBefore: string): boolean =>
  /[\p{Script=Latin}\d._%+`-]$/u.test(textBefore);

/** Nobody calls a concept like this, so it is a text with an “@” in it. */
const isSentence = (text: string): boolean =>
  text.length > 60 || text.split(/\s+/).length > 6 || /[.,;:!?](\s|$)/.test(text);

/** Nothing means that the user is not looking for anything, and the list should go. */
export function mentionOptions(
  query: string,
  { concepts, topics }: Knowledge,
  /** Whose text it is. It does not link to itself. */
  ownerId: Id,
): MentionOption[] {
  if (/^\s/.test(query)) return [];
  const others = [...concepts.values()].filter(({ id }) => id !== ownerId);

  const title = query.trim();
  const found = title
    ? rankConcepts(others, title, MAX_OPTIONS)
    : others.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_OPTIONS);
  const options = found.map((concept): MentionOption => ({
    type: 'concept',
    id: concept.id,
    title: concept.title,
    otherName: foundAs(title, concept.title, concept.otherNames),
    hint: topics.get(concept.topicIds[0] ?? '')?.name,
  }));

  if (!title || conceptCalled(concepts.values(), title) || isSentence(title)) return options;
  return [
    ...(options.length === 0 ? [{ type: 'none' as const }] : options),
    { type: 'new', title },
  ];
}
