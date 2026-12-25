import type { TableName } from '@/contract';
import { COLLECTION_NAMES } from '@/domain';
import { DEFINITIONS } from '../records/definitions';

/**
 * SQL for what is in the trash. There is no table for it: a record is in the trash when its latest deletion in
 * "changes" still has the record, and it does not exist again. Every fragment expects the workspace in ?1.
 */

const exists = (table: TableName, id: string) =>
  `EXISTS (SELECT 1 FROM ${DEFINITIONS[table].table} t WHERE t.workspace_id = ?1 AND t.id = ${id})`;

const isBack = `CASE c.table_name ${COLLECTION_NAMES.map((name) => `WHEN '${name}' THEN ${exists(name, 'c.record_id')}`).join(' ')} END`;

/**
 * The latest deletion of every record, also of those that exist again (`is_back`). SQLite would read the whole log
 * to find them, so the index is named: `changes_by_step` for a few steps.
 */
export const deletions = (
  condition = 'true',
  index: 'changes_deletions' | 'changes_by_step' = 'changes_deletions',
) => `
  SELECT c.table_name, c.record_id, c.revision, c.step_id, c.at, c.actor, ${isBack} AS is_back
  FROM changes c INDEXED BY ${index}
  WHERE c.workspace_id = ?1 AND c.kind = 'delete' AND c.before IS NOT NULL
    AND c.table_name IN (${COLLECTION_NAMES.map((name) => `'${name}'`).join(', ')})
    AND ${condition}
    AND NOT EXISTS (SELECT 1 FROM changes later
      WHERE later.workspace_id = ?1 AND later.table_name = c.table_name AND later.record_id = c.record_id
        AND later.kind = 'delete' AND later.revision > c.revision)`;

/** The row of "changes" with the deletion `d`. */
export const DELETED_RECORD = `changes r ON r.workspace_id = ?1 AND r.revision = d.revision
  AND r.table_name = d.table_name AND r.record_id = d.record_id AND r.kind = 'delete'`;

/** The text of the deleted concept or question in the row `r`. */
export const DOCUMENT_OF_DELETED = `coalesce(r.before->>'$.documentId', r.before->>'$.answerDocumentId')`;

/** Ids of the texts that belong to something that exists. */
export const DOCUMENTS_OF_LIVING = `
  SELECT document_id AS id FROM concepts WHERE workspace_id = ?1 AND document_id IS NOT NULL
  UNION ALL
  SELECT answer_document_id FROM questions WHERE workspace_id = ?1 AND answer_document_id IS NOT NULL`;

/** Ids of the texts that belong to something in the trash. */
export const documentsOfDeleted = (condition?: string) => `
  SELECT ${DOCUMENT_OF_DELETED} AS id FROM (${deletions(condition)}) d JOIN ${DELETED_RECORD}
  WHERE NOT d.is_back AND d.table_name IN ('concepts', 'questions') AND ${DOCUMENT_OF_DELETED} IS NOT NULL`;
