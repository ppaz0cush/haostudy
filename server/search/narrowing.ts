import { linksInDrawing, type Id } from '@/domain';
import { DEFINITIONS } from '../records/definitions';
import { CURRENT_WORKSPACE } from '../shared/selection';
import type { SearchRequest } from './schema';

const hasAddress = (text: string) =>
  `(instr(${text}, '/concepts/') > 0 OR instr(${text}, '/questions/') > 0)`;

/**
 * What the chosen boards that are drawings lead to. Only `linksInDrawing` knows what a link is, here as in the app. But a drawing can have a megabyte, which takes
 * too long to pass on, so only the shapes with an address leave the database. It counts each shape as a row that it reads. Looking for the links themselves with
 * `json_tree` would be a hundred for each.
 */
export async function findDrawnLinks(
  db: D1Database,
  { boardIds }: SearchRequest,
): Promise<readonly Id[]> {
  if (!boardIds) return [];
  const { results } = await db
    .prepare(
      `SELECT shape.value AS shape
       FROM board_drawings b CROSS JOIN drawings d ON d.workspace_id = b.workspace_id AND d.id = b.drawing_id
       CROSS JOIN json_each(d.content, '$.scene') part CROSS JOIN json_each(d.content, part.fullkey) shape
       WHERE b.workspace_id = ${CURRENT_WORKSPACE} AND b.board_id IN (${chosen('?1')})
         AND ${hasAddress('d.content')} AND ${hasAddress('shape.value')}`,
    )
    .bind(JSON.stringify(boardIds))
    .all<{ shape: string }>();
  return results.flatMap(({ shape }) => linksInDrawing(shape).map(({ id }) => id));
}

/** Records of any type that are one of these, or refer to one of them in this list. `ids` is a parameter with JSON. */
const isOrRefersTo = (list: 'topicIds' | 'subpageIds', ids: string): string =>
  [
    chosen(ids),
    ...Object.values(DEFINITIONS).flatMap(({ fields: { [list]: field } }) =>
      field?.kind === 'ids'
        ? `SELECT ${field.owner} FROM ${field.table}
           WHERE workspace_id = ${CURRENT_WORKSPACE} AND ${field.item} IN (${chosen(ids)})`
        : [],
    ),
  ].join(' UNION ALL ');

const chosen = (ids: string) => `SELECT value FROM json_each(${ids})`;

/**
 * Which records the search looks through, in addition to their type: what `matchSearch` says in the app. `bind` makes a parameter of the statement out of a value.
 */
export function narrow(
  column: string,
  { boardIds, topicIds, subpageIds }: SearchRequest,
  drawnLinks: readonly Id[],
  bind: (value: string) => string,
): string {
  const conditions: string[] = [];
  if (topicIds) conditions.push(isOrRefersTo('topicIds', bind(JSON.stringify(topicIds))));
  if (subpageIds) conditions.push(isOrRefersTo('subpageIds', bind(JSON.stringify(subpageIds))));
  if (boardIds) {
    const boards = bind(JSON.stringify(boardIds));
    conditions.push(
      `${chosen(boards)} UNION ALL ${chosen(bind(JSON.stringify(drawnLinks)))} UNION ALL
       SELECT concept_id FROM board_nodes INDEXED BY board_nodes_once_per_board
       WHERE workspace_id = ${CURRENT_WORKSPACE} AND board_id IN (${chosen(boards)})`,
    );
  }
  return conditions.map((ids) => ` AND ${column} IN (${ids})`).join('');
}
