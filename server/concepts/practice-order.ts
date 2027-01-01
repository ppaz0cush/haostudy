import { COMES_AGAIN_AFTER, forgottenSince, moveDay, PRIORITIES, RATINGS, STRENGTH } from '@/domain';
import { dayAt, isWithin } from '../shared/dates';
import { toPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import {
  allOf,
  CURRENT_WORKSPACE,
  withIds,
  type Condition,
  type Found,
} from '../shared/selection';
import { RESULT } from '../shared/table-filter';

/*
 * What `conceptsForPractice` says in the app: what is left out when everything is mixed, and in which order the weakest come first.
 */

/** Whether it is time to practice the concept `t` again. */
export function isDue(timeZone: string, now = Date.now()): Condition {
  const today = dayAt(now, timeZone);
  const again = RATINGS.map((rating) => {
    const last = moveDay(today, -COMES_AGAIN_AFTER[rating]);
    return allOf([
      { sql: 't.last_result = ?', values: [rating] },
      ...isWithin('t.practiced_at', { type: 'between', from: null, to: last }, timeZone),
    ]);
  });
  const conditions = [
    { sql: `${RESULT} = 'never'`, values: [forgottenSince(now)] },
    ...again,
  ];
  return {
    sql: conditions.map(({ sql }) => `(${sql})`).join(' OR '),
    values: conditions.flatMap(({ values }) => values),
  };
}

const placeIn = (column: string, values: Readonly<Record<string, number>>): string =>
  `CASE ${column} ${Object.entries(values)
    .map(([value, place]) => `WHEN '${value}' THEN ${place}`)
    .join(' ')} END`;

const PRIORITY = placeIn(
  'f.priority',
  Object.fromEntries(PRIORITIES.map((priority, place) => [priority, place])),
);

interface Request<T> {
  conditions: readonly Condition[];
  before: readonly D1PreparedStatement[];
  isComplete: boolean;
  limit: number;
  offset: number;
  convert: (found: Found<'concepts'>) => T;
}

/** The weakest topic first, and in it the weakest concepts. One with several topics comes with the weakest of them, once. */
export async function listForPractice<T>(
  db: D1Database,
  { conditions, before, isComplete, limit, offset, convert }: Request<T>,
): Promise<Page<T>> {
  const { sql, values } = allOf(conditions);
  const results = await db.batch<{ id: string; total: number }>([
    ...before,
    db
      .prepare(
        `WITH found AS MATERIALIZED (
           SELECT t.id, ${placeIn(RESULT, STRENGTH)} AS strength, t.priority, coalesce(t.practiced_at, '') AS practiced
           FROM concepts t WHERE t.workspace_id = ${CURRENT_WORKSPACE} AND ${sql}
         ), filed AS MATERIALIZED (
           SELECT f.id, f.strength, coalesce(l.topic_id, '') AS topic FROM found f
           LEFT JOIN concept_topics l ON l.workspace_id = ${CURRENT_WORKSPACE} AND l.concept_id = f.id
         ), ranked AS MATERIALIZED (
           SELECT topic, row_number() OVER (ORDER BY avg(strength), topic) AS place FROM filed GROUP BY topic
         ), places AS MATERIALIZED (
           SELECT i.id, min(r.place) AS place FROM filed i JOIN ranked r ON r.topic = i.topic GROUP BY i.id
         )
         SELECT f.id, count(*) OVER () AS total FROM found f JOIN places p ON p.id = f.id
         ORDER BY p.place, f.strength, ${PRIORITY}, f.practiced, f.id LIMIT ? OFFSET ?`,
      )
      .bind(forgottenSince(Date.now()), ...values, limit, offset),
  ]);
  const rows = results.at(-1)!.results;
  const ids = rows.map(({ id }) => id);
  const { concepts } = await read(db, { concepts: withIds('concepts', ids) });
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const items = ids.flatMap((id) => {
    const concept = byId.get(id);
    return concept ? [convert(concept)] : [];
  });
  return toPage(items, rows[0]?.total ?? 0, offset, isComplete);
}
