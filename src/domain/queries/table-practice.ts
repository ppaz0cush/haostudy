import { PRIORITIES } from '../entities/common';
import type { Concept } from '../entities/concept';
import type { Rating } from '../entities/practice-result';
import type { TablePracticeOrder } from '../entities/table-view';
import { dayOf } from './date-filter';
import { forgottenSince, resultOf, type ResultFilterValue } from './table-filter';

/** After how many days a concept comes again when everything is mixed. Tomorrow is the first of them, however late it is. */
export const COMES_AGAIN_AFTER: Readonly<Record<Rating, number>> = { no: 1, partly: 3, good: 7 };

/** From the weakest to the best. What was never practiced is better than what the user did not know. */
export const STRENGTH: Readonly<Record<ResultFilterValue, number>> = {
  no: 0,
  never: 1,
  partly: 2,
  good: 3,
};

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/** Those of a table view that are practiced now, in this order. Their number is what the button says. */
export function conceptsForPractice(
  concepts: readonly Concept[],
  order: TablePracticeOrder,
  { now = Date.now(), random = Math.random }: { now?: number; random?: () => number } = {},
): Concept[] {
  const forgotten = forgottenSince(now);
  const mixed = shuffle(concepts, random);
  if (order === 'weak')
    return weakestFirst(mixed, (concept) => STRENGTH[resultOf(concept, forgotten)]);
  const today = dayNumber(dayOf(new Date(now)));
  return mixed.filter((concept) => {
    const result = resultOf(concept, forgotten);
    if (result === 'never') return true;
    return today - dayNumber(dayOf(new Date(concept.practicedAt!))) >= COMES_AGAIN_AFTER[result];
  });
}

/** The weakest topic first, and in it the weakest concepts. One with several topics comes with the weakest of them, once. */
function weakestFirst(concepts: readonly Concept[], strengthOf: (concept: Concept) => number) {
  const topicsOf = ({ topicIds }: Concept) => (topicIds.length > 0 ? topicIds : ['']);
  const sums = new Map<string, { sum: number; count: number; place: number }>();
  for (const concept of concepts) {
    for (const id of topicsOf(concept)) {
      const { sum, count, place } = sums.get(id) ?? { sum: 0, count: 0, place: sums.size };
      sums.set(id, { sum: sum + strengthOf(concept), count: count + 1, place });
    }
  }
  const topics = [...sums].map(([id, { sum, count, place }]) => ({ id, mean: sum / count, place }));
  topics.sort((a, b) => a.mean - b.mean || a.place - b.place);
  const rankOf = new Map(topics.map(({ id }, rank) => [id, rank]));
  const rows = concepts.map((concept) => ({
    concept,
    topic: Math.min(...topicsOf(concept).map((id) => rankOf.get(id)!)),
    strength: strengthOf(concept),
  }));
  return rows
    .toSorted(
      (a, b) =>
        a.topic - b.topic ||
        a.strength - b.strength ||
        PRIORITIES.indexOf(a.concept.priority) - PRIORITIES.indexOf(b.concept.priority) ||
        (a.concept.practicedAt ?? '').localeCompare(b.concept.practicedAt ?? ''),
    )
    .map(({ concept }) => concept);
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}
