import { transact, useEntities } from '@/data';
import {
  conceptsForPractice,
  correctResult,
  recordResult,
  type Id,
  type Rating,
  type TablePracticeOrder,
} from '@/domain';
import { choiceOf } from '@/shared/ui/choices';
import { RESULT_CHOICES } from '@/features/fields';
import { goTo, pathOf, routes } from '@/navigation';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

const ORDERS = ['random', 'weak', 'repeat'] as const;

export interface RunningPractice {
  title: string;
  /** `repeat` is what was not good the last time. */
  order: (typeof ORDERS)[number];
  conceptIds: readonly Id[];
  /** Of the concept that is asked now. At the end, the number of all. */
  index: number;
  /** The result that each concept got, so that going back corrects it instead of adding another one. */
  results: Readonly<Record<Id, Id>>;
  /** Where he was when he began. */
  from: string;
}

/** Only where he is. Every rating is stored at once as a result of its concept, so nothing is lost with this. The same in every tab, and after a reload. */
export const usePractice = createPersistedStore<{ running: RunningPractice | null }>(
  'practice',
  {
    running: z
      .object({
        title: z.string(),
        order: z.enum(ORDERS),
        conceptIds: z.array(z.string()),
        index: z.number(),
        results: z.record(z.string(), z.string()),
        from: z.string(),
      })
      .nullable()
      .catch(null),
  },
  { syncTabs: true },
);

/**
 * Practices these concepts one at a time, and goes to the page for it. `title` is what the user reads above them, usually the name of the table view. All of them are taken in
 * the order that `order` says, whatever their type is; only `random` leaves out what was just practiced. Another practice that was going on is over, and nothing of it is
 * lost, because every rating is stored at once. Without any concept, nothing happens.
 */
export function startPractice(
  title: string,
  conceptIds: readonly Id[],
  order: TablePracticeOrder,
): void {
  const { concepts } = useEntities.getState();
  const existing = conceptIds.flatMap((id) => concepts.get(id) ?? []);
  const chosen = conceptsForPractice(existing, order).map(({ id }) => id);
  if (chosen.length === 0) return;
  const here = pathOf(window.location.href) ?? routes.start;
  // A page that is read while practicing can have a table view on it as well.
  const earlier = here.startsWith(routes.practice) ? usePractice.getState().running?.from : here;
  usePractice.setState({
    running: {
      title,
      order,
      conceptIds: chosen,
      index: 0,
      results: {},
      from: earlier ?? routes.start,
    },
  });
  goTo(routes.practice);
}

const change = (patch: (running: RunningPractice) => Partial<RunningPractice>): void =>
  usePractice.setState(({ running }) => ({
    running: running && { ...running, ...patch(running) },
  }));

/** Once more, in another order, with what was not good. */
export const repeat = (conceptIds: readonly Id[]): void => {
  const { concepts } = useEntities.getState();
  const existing = conceptIds.flatMap((id) => concepts.get(id) ?? []);
  change(() => ({
    order: 'repeat',
    conceptIds: conceptsForPractice(existing, 'weak').map(({ id }) => id),
    index: 0,
    results: {},
  }));
};

export const goBack = (): void => change(({ index }) => ({ index: Math.max(0, index - 1) }));
/** Without a result, for a concept that was deleted meanwhile. */
export const goOn = (): void => change(({ index }) => ({ index: index + 1 }));

/** Stores how well he knew the present concept, and goes on with the next one. After going back, the same result is corrected. */
export function rate(rating: Rating): void {
  const { running } = usePractice.getState();
  const conceptId = running?.conceptIds[running.index];
  if (!conceptId) return;
  const earlier = running.results[conceptId];
  const resultId = transact(
    { label: `Practice: ${choiceOf(RESULT_CHOICES, rating).label}` },
    (tx) =>
      earlier && correctResult(tx, earlier, rating) ? earlier : recordResult(tx, conceptId, rating),
  );
  if (!resultId) return;
  change(({ index, results }) => ({
    index: index + 1,
    results: { ...results, [conceptId]: resultId },
  }));
}

export function stop({ from }: RunningPractice): void {
  goTo(from);
  usePractice.setState({ running: null });
}

/** What each concept of this practice was rated. A rating can be undone or corrected elsewhere, so this is read from the results themselves. */
export function useRatings({ results }: RunningPractice): ReadonlyMap<Id, Rating> {
  const stored = useEntities((state) => state.practiceResults);
  return new Map(
    Object.entries(results).flatMap(([conceptId, id]) => {
      const rating = stored.get(id)?.rating;
      return rating ? [[conceptId, rating] as const] : [];
    }),
  );
}

export const countRatings = (ratings: Iterable<Rating>): Record<Rating, number> => {
  const counts = { no: 0, partly: 0, good: 0 };
  for (const rating of ratings) counts[rating]++;
  return counts;
};
