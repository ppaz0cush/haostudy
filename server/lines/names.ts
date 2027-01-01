import { ASKS_ABOUT_ID, type RelationshipType } from '@/domain';
import { ApiError } from '../http/errors';
import type { WorkingCopy } from '../shared/working-copy';
import { whyNever } from '../workspaces/spaces';

const fold = (name: string): string => name.trim().normalize().toLowerCase();

export const isCalled = ({ name }: Pick<RelationshipType, 'name'>, given: string): boolean =>
  fold(name) === fold(given);

/** The kind of line that is meant, by its id or its name. `place` tells the caller which part of a request is wrong. */
export function findKind(copy: WorkingCopy, given: string, place: string): RelationshipType {
  const all = copy.list('relationshipTypes').toSorted((a, b) => a.order - b.order);
  const known = all.find(({ id }) => id === given.trim());
  if (known) return known;
  const named = all.filter((kind) => isCalled(kind, given));
  if (named.length === 1) return named[0]!;
  const isAboutQuestions = given.trim() === ASKS_ABOUT_ID || fold(given) === 'asks about';
  const never = isAboutQuestions && whyNever(copy.space, 'practiceResults');
  if (never) throw new ApiError('bad_request', `${place}: ${never}`);
  const offered = (named.length > 1 ? named : all)
    .slice(0, 50)
    .map(({ id, name, inverseName, directed }) =>
      directed
        ? `"${name}", from the other side "${inverseName}" (${id})`
        : `"${name}", the same from both sides (${id})`,
    );
  throw new ApiError(
    'inconsistent',
    `${place}: ${named.length > 1 ? `several kinds of line are called "${given}", so send the id` : `there is no kind of line "${given}"`}. There are: ${offered.join('; ')}. For words that fit only this line, use \`label\``,
  );
}
