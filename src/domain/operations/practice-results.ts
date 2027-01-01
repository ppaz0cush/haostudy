import type { Id, PracticeResult, Rating } from '../entities';
import { createId, nowIso } from '../ids';
import { indexBy } from '../queries/indexes';
import type { Tx } from '../transaction';

/** Those that count as practice, the first one first. An answer that was never rated does not. */
const inOrder = (results: readonly PracticeResult[] | undefined): PracticeResult[] =>
  (results ?? [])
    .filter(({ rating }) => rating !== null)
    .toSorted((a, b) => (`${a.practicedAt} ${a.id}` < `${b.practicedAt} ${b.id}` ? -1 : 1));

const resultsOf = (tx: Tx, conceptId: Id): PracticeResult[] =>
  inOrder(tx.list('practiceResults').filter((result) => result.conceptId === conceptId));

/**
 * Writes down again what the results of concepts say: the last one, its date, and how many there are. That is all there is to know about it, so it can be done whenever two computers have
 * changed something at once, and the summary is right afterwards. It is no edit, so “recently modified” keeps meaning that the content has changed.
 */
export function summarizeResults(tx: Tx, conceptIds: readonly Id[]): void {
  if (conceptIds.length === 0) return;
  const byConcept = indexBy(tx.list('practiceResults'), ({ conceptId }) => [conceptId]);
  for (const id of conceptIds) {
    const results = inOrder(byConcept.get(id));
    const last = results.at(-1);
    tx.update('concepts', id, {
      lastResult: last?.rating ?? null,
      practicedAt: last?.practicedAt ?? null,
      practiceCount: results.length,
    });
  }
}

/** Notes how well the user knew a concept. Returns the id of the result, and null when the concept does not exist any more. */
export function recordResult(tx: Tx, conceptId: Id, rating: Rating): Id | null {
  const concept = tx.get('concepts', conceptId);
  if (!concept) return null;
  const now = nowIso();
  const last = concept.practicedAt;
  const result: PracticeResult = {
    id: createId('res'),
    conceptId,
    // The last one is the one that counts, also when the clock was set back.
    practicedAt: last && last >= now ? new Date(Date.parse(last) + 1).toISOString() : now,
    rating,
    previousRating: concept.lastResult,
    documentId: null,
    seconds: null,
    createdAt: now,
    updatedAt: now,
  };
  tx.put('practiceResults', result);
  summarizeResults(tx, [conceptId]);
  return result.id;
}

/** The one from which a concept has its last result and its date. */
export const lastResultOf = (
  results: Iterable<PracticeResult>,
  conceptId: Id,
): PracticeResult | undefined =>
  inOrder([...results].filter((result) => result.conceptId === conceptId)).at(-1);

/** Why the last result of a concept cannot have this date; null when it can. It stays the last one, because the results are a chain: each says what was before it. */
export function findPracticedProblem(
  results: Iterable<PracticeResult>,
  last: PracticeResult,
  practicedAt: string,
  now: string = nowIso(),
): 'invalid' | 'future' | 'overtaken' | null {
  if (Number.isNaN(Date.parse(practicedAt))) return 'invalid';
  if (practicedAt > now) return 'future';
  const before = [...results].filter(({ id }) => id !== last.id);
  const previous = lastResultOf(before, last.conceptId);
  return previous && practicedAt <= previous.practicedAt ? 'overtaken' : null;
}

/** Corrects when the user practiced a concept last. Returns whether that was possible. */
export function correctPracticedAt(tx: Tx, id: Id, practicedAt: string): boolean {
  const result = tx.get('practiceResults', id);
  if (!result || !isLastResult(tx, result)) return false;
  if (findPracticedProblem(tx.list('practiceResults'), result, practicedAt)) return false;
  tx.update('practiceResults', id, { practicedAt, updatedAt: nowIso() });
  summarizeResults(tx, [result.conceptId]);
  return true;
}

export const isLastResult = (tx: Tx, { id, conceptId }: PracticeResult): boolean =>
  resultsOf(tx, conceptId).at(-1)?.id === id;

/** For a wrong key. Only the last result of a concept can be corrected, because the next one began from what it said. Returns whether that was possible. */
export function correctResult(tx: Tx, id: Id, rating: Rating): boolean {
  const result = tx.get('practiceResults', id);
  if (!result || !isLastResult(tx, result)) return false;
  tx.update('practiceResults', id, { rating, updatedAt: nowIso() });
  summarizeResults(tx, [result.conceptId]);
  return true;
}

/** Changes what the next result began from, because this one changes. */
function passOn(tx: Tx, { id, conceptId, rating }: PracticeResult, instead: Rating | null): void {
  const results = resultsOf(tx, conceptId);
  const next = results[results.findIndex((other) => other.id === id) + 1];
  if (!next || next.id === id || next.previousRating !== rating) return;
  // No new date, because nobody has changed that one: a deletion elsewhere must not give way to this.
  tx.update('practiceResults', next.id, { previousRating: instead });
}

/** Whether the results of its concept stay in their order if this one has another date. Another one can have been noted or corrected in between since. */
function keepsOrder(tx: Tx, result: PracticeResult, practicedAt: string): boolean {
  const now = resultsOf(tx, result.conceptId);
  const then = inOrder(now.map((other) => (other.id === result.id ? { ...other, practicedAt } : other)));
  return then.every(({ id }, place) => id === now[place]?.id);
}

/** Undoes that a result or its date was corrected, unless that was changed again since. Its concept has to be counted again then. */
export function takeBackCorrectedResult(
  tx: Tx,
  original: PracticeResult,
  corrected: PracticeResult,
): void {
  const result = tx.get('practiceResults', corrected.id);
  if (!result) return;
  if (original.rating !== corrected.rating && result.rating === corrected.rating) {
    passOn(tx, result, original.rating);
    tx.update('practiceResults', result.id, { rating: original.rating, updatedAt: nowIso() });
  }
  if (
    original.practicedAt !== corrected.practicedAt &&
    result.practicedAt === corrected.practicedAt &&
    keepsOrder(tx, result, original.practicedAt)
  ) {
    tx.update('practiceResults', result.id, {
      practicedAt: original.practicedAt,
      updatedAt: nowIso(),
    });
  }
}

/** Takes a result back, as if it had never been. The one after it then began from what was before both. */
export function takeBackResult(tx: Tx, id: Id): void {
  const result = tx.get('practiceResults', id);
  if (!result) return;
  passOn(tx, result, result.previousRating);
  tx.remove('practiceResults', id);
  summarizeResults(tx, [result.conceptId]);
}
