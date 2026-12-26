import type { Id } from '@/domain';
import { ApiError } from '../http/errors';
import { CURRENT_WORKSPACE } from './selection';

export interface ConceptOrQuestion {
  id: Id;
  type: 'concept' | 'question';
  title: string;
}

/** For a request about one of them that does not say which of both it is. */
export const prepareConceptOrQuestion = (db: D1Database, id: Id): D1PreparedStatement =>
  db
    .prepare(
      `SELECT id, 'concept' AS type, title FROM concepts
       WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1
       UNION ALL
       SELECT id, 'question', title FROM questions
       WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1`,
    )
    .bind(id);

export function requireConceptOrQuestion(result: D1Result | undefined, id: Id): ConceptOrQuestion {
  const found = result?.results[0] as ConceptOrQuestion | undefined;
  if (found) return found;
  throw new ApiError(
    'not_found',
    `There is no concept or question "${id}". GET /search finds them by their words`,
  );
}
