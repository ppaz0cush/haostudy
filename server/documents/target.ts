import { documentIdFor, type Id, type TextCollection } from '@/domain';
import {
  allOf,
  CURRENT_WORKSPACE,
  isOneOf,
  select,
  type Condition,
  type Selection,
  type Subquery,
} from '../shared/selection';

/** Selects one document and whose it is. */
type Target = { [K in 'documents' | TextCollection]: Selection<K> } & {
  /** Selects the ids of the document, for the use in other conditions. */
  documentIds: Subquery;
};

const is = (column: string, id: Id): Condition => ({ sql: `${column} = ?`, values: [id] });

/**
 * With the question of an attempt, which has no title of its own. One list of ids instead of an OR, for which SQLite
 * would read all questions.
 */
const withAttempted = (questions: Subquery, attempt: Condition): Condition =>
  isOneOf('t.id', {
    select: `${questions.select} UNION ALL
          SELECT question_id FROM attempts WHERE workspace_id = ${CURRENT_WORKSPACE} AND ${attempt.sql}`,
    values: [...questions.values, ...attempt.values],
  });

/** The same with the concept of a result. */
const withPracticed = (concepts: Subquery, result: Condition): Condition =>
  isOneOf('t.id', {
    select: `${concepts.select} UNION ALL
          SELECT concept_id FROM practice_results WHERE workspace_id = ${CURRENT_WORKSPACE} AND ${result.sql}`,
    values: [...concepts.values, ...result.values],
  });

/** A document can be asked for by its own id, or by that of whose text it is, which is what most callers know. */
export function targetOf(id: Id): Target {
  if (id.startsWith('doc_')) {
    return {
      documents: select('documents', is('t.id', id)),
      concepts: select(
        'concepts',
        withPracticed(
          {
            select: `SELECT id FROM concepts WHERE workspace_id = ${CURRENT_WORKSPACE} AND document_id = ?`,
            values: [id],
          },
          is('document_id', id),
        ),
      ),
      questions: select(
        'questions',
        withAttempted(
          {
            select: `SELECT id FROM questions WHERE workspace_id = ${CURRENT_WORKSPACE} AND answer_document_id = ?`,
            values: [id],
          },
          is('document_id', id),
        ),
      ),
      attempts: select('attempts', is('t.document_id', id)),
      templates: select('templates', is('t.document_id', id)),
      practiceResults: select('practiceResults', is('t.document_id', id)),
      documentIds: { select: 'SELECT ?', values: [id] },
    };
  }
  const documentIds: Subquery = {
    // D1 joins at most five parts at once.
    select: `SELECT ? UNION ALL SELECT document_id FROM (
          SELECT document_id FROM concepts WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND document_id IS NOT NULL UNION ALL
          SELECT answer_document_id FROM questions WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND answer_document_id IS NOT NULL UNION ALL
          SELECT document_id FROM attempts WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND document_id IS NOT NULL UNION ALL
          SELECT document_id FROM templates WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND document_id IS NOT NULL UNION ALL
          SELECT document_id FROM practice_results WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND document_id IS NOT NULL)`,
    values: [documentIdFor(id), id, id, id, id, id],
  };
  return {
    documents: select('documents', isOneOf('t.id', documentIds)),
    concepts: select('concepts', withPracticed({ select: 'SELECT ?', values: [id] }, is('id', id))),
    questions: select(
      'questions',
      withAttempted({ select: 'SELECT ?', values: [id] }, is('id', id)),
    ),
    attempts: select('attempts', is('t.id', id)),
    templates: select('templates', is('t.id', id)),
    practiceResults: select('practiceResults', is('t.id', id)),
    documentIds,
  };
}

/** A drawing belongs to one document or board, so those of another one are left out, also of a board in the trash. */
export const drawingsFor = (
  { documentIds }: Pick<Target, 'documentIds'>,
  drawingIds: readonly Id[],
): Selection<'drawings'> =>
  select(
    'drawings',
    allOf([
      isOneOf('t.id', drawingIds),
      {
        sql: `NOT EXISTS (SELECT 1 FROM documents d WHERE d.workspace_id = t.workspace_id
                AND instr(d.blocks, t.id) > 0 AND d.id NOT IN (${documentIds.select}))`,
        values: documentIds.values,
      },
      {
        sql: `NOT EXISTS (SELECT 1 FROM board_drawings b WHERE b.workspace_id = t.workspace_id AND b.drawing_id = t.id)
              AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.workspace_id = t.workspace_id AND c.kind = 'delete'
                AND c.table_name = 'boards' AND instr(c.before, '"' || t.id || '"') > 0)`,
        values: [],
      },
    ]),
  );
