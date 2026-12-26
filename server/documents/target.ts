import { documentIdFor, type Id } from '@/domain';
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
interface Target {
  documents: Selection<'documents'>;
  concepts: Selection<'concepts'>;
  questions: Selection<'questions'>;
  templates: Selection<'templates'>;
  /** Selects the ids of the document, for the use in other conditions. */
  documentIds: Subquery;
}

const is = (column: string, id: Id): Condition => ({ sql: `${column} = ?`, values: [id] });

/** A document can be asked for by its own id, or by that of whose text it is, which is what most callers know. */
export function targetOf(id: Id): Target {
  if (id.startsWith('doc_')) {
    return {
      documents: select('documents', is('t.id', id)),
      concepts: select('concepts', is('t.document_id', id)),
      questions: select('questions', is('t.answer_document_id', id)),
      templates: select('templates', is('t.document_id', id)),
      documentIds: { select: 'SELECT ?', values: [id] },
    };
  }
  const documentIds: Subquery = {
    select: `SELECT ? UNION ALL
          SELECT document_id FROM concepts WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND document_id IS NOT NULL UNION ALL
          SELECT answer_document_id FROM questions WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND answer_document_id IS NOT NULL UNION ALL
          SELECT document_id FROM templates WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ? AND document_id IS NOT NULL`,
    values: [documentIdFor(id), id, id, id],
  };
  return {
    documents: select('documents', isOneOf('t.id', documentIds)),
    concepts: select('concepts', is('t.id', id)),
    questions: select('questions', is('t.id', id)),
    templates: select('templates', is('t.id', id)),
    documentIds,
  };
}

/** A drawing belongs to one document, so those that another one shows are left out. */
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
    ]),
  );
