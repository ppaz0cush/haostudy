import { TABLE_NAMES, type TableName } from '@/contract';
import { COLLECTION_NAMES, textFieldsOf } from '@/domain';
import { DEFINITIONS } from '../records/definitions';

/**
 * SQL for what is in the trash. There is no table for it: a record is in the trash when its latest deletion in
 * "changes" still has the record, and it does not exist again. Every fragment expects the workspace in ?1.
 */

const exists = (table: TableName, id: string) =>
  `EXISTS (SELECT 1 FROM ${DEFINITIONS[table].table} t WHERE t.workspace_id = ?1 AND t.id = ${id})`;

/** Whether the record that a row is about exists; null when this version does not know its table. */
export const isPresent = (row: string): string =>
  `CASE ${row}.table_name ${TABLE_NAMES.map((name) => `WHEN '${name}' THEN ${exists(name, `${row}.record_id`)}`).join(' ')} END`;

/**
 * The latest deletion of every record, also of those that exist again (`is_back`). SQLite would read the whole log
 * to find them, so the index is named: `changes_by_step` for a few steps.
 */
export const deletions = (
  condition = 'true',
  index: 'changes_deletions' | 'changes_by_step' = 'changes_deletions',
) => `
  SELECT c.table_name, c.record_id, c.revision, c.step_id, c.at, c.actor, ${isPresent('c')} AS is_back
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

/**
 * Where records name a text that belongs to them, such as the `documentId` of a concept. Texts without an owner are
 * deleted for good with the trash, so nobody may forget one: the compiler asks for them in `REFERENCES` of the domain.
 */
export const TEXT_FIELDS = COLLECTION_NAMES.flatMap((name) =>
  Object.entries(DEFINITIONS[name].fields).flatMap(([field, definition]) =>
    definition.kind === 'value' && textFieldsOf(name).includes(field)
      ? [{ name, path: `$.${field}`, table: DEFINITIONS[name].table, column: definition.column }]
      : [],
  ),
);

/** How many texts belong to the deleted record in the row `r`. */
export const NUMBER_OF_TEXTS = [...new Set(TEXT_FIELDS.map(({ path }) => path))]
  .map((path) => `(r.before->>'${path}' IS NOT NULL)`)
  .join(' + ');

/** The texts that belong to something that exists, and to what. */
export const TEXTS_OF_LIVING = TEXT_FIELDS.map(
  ({ name, table, column }) =>
    `SELECT ${column} AS id, '${name}' AS owner_table, id AS owner_id FROM ${table}
     WHERE workspace_id = ?1 AND ${column} IS NOT NULL`,
).join(' UNION ALL ');

const FIELDS = TEXT_FIELDS.map(({ name, path }) => `('${name}', '${path}')`).join(', ');

/** The same of what is in the trash. */
export const textsOfDeleted = (condition?: string) => `
  SELECT r.before->>f.column2 AS id, d.table_name AS owner_table, d.record_id AS owner_id
  FROM (${deletions(condition)}) d CROSS JOIN (VALUES ${FIELDS}) f ON f.column1 = d.table_name
  JOIN ${DELETED_RECORD}
  WHERE NOT d.is_back AND r.before->>f.column2 IS NOT NULL`;

/** The drawings that are boards, and those boards. Whoever deletes drawings has to ask for them, as for the texts above. */
export const DRAWINGS_OF_LIVING = `
  SELECT l.drawing_id AS id, 'boards' AS owner_table, l.board_id AS owner_id
  FROM board_drawings l CROSS JOIN boards b ON b.workspace_id = l.workspace_id AND b.id = l.board_id
  WHERE l.workspace_id = ?1`;

/** The same of the boards in the trash. */
export const drawingsOfDeleted = (condition = 'true') => `
  SELECT part.value AS id, d.table_name AS owner_table, d.record_id AS owner_id
  FROM (${deletions(`c.table_name = 'boards' AND ${condition}`)}) d JOIN ${DELETED_RECORD}
  CROSS JOIN json_each(r.before, '$.drawingIds') part WHERE NOT d.is_back`;

/** Only their ids. */
export const DOCUMENTS_OF_LIVING = `SELECT id FROM (${TEXTS_OF_LIVING})`;
export const documentsOfDeleted = (condition?: string) =>
  `SELECT id FROM (${textsOfDeleted(condition)})`;
