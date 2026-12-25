import type { DatabaseSync } from 'node:sqlite';
import { quoteName, readTables } from './tables.ts';

const FORM = String.raw`(?:att|doc|drw)_[\w-]+`;

/**
 * Of these files, documents or drawings of a workspace, those that no text in the database mentions. That covers present
 * and earlier content, what is in the trash, and places that a later version adds, so nobody has to remember this code.
 * An id of another form would not be found, so it is left out.
 */
export function withoutMention<T extends { id: string }>(
  db: DatabaseSync,
  workspaceId: string,
  records: readonly T[],
): T[] {
  const mentioned = new Set<string>();
  for (const sql of textsOf(db)) {
    for (const { text } of db.prepare(sql).iterate({ workspaceId })) {
      for (const id of String(text).match(new RegExp(FORM, 'g')) ?? []) mentioned.add(id);
    }
  }
  const isKnownForm = new RegExp(`^${FORM}$`);
  return records.filter(({ id }) => isKnownForm.test(id) && !mentioned.has(id));
}

/** Every column with text, except those that say what a row is about: nothing is in use because it exists. */
const textsOf = (db: DatabaseSync): string[] =>
  readTables(db)
    .filter(({ name }) => name !== 'attachments')
    .flatMap(({ name: table }) => {
      const columns = db.prepare('SELECT name, type FROM pragma_table_info(?)').all(table);
      const isInWorkspace = columns.some(({ name }) => name === 'workspace_id');
      const isAboutItself = `table_name IN ('attachments', 'documents', 'drawings')`;
      return columns
        .filter(({ name, type }) => type === 'TEXT' && name !== 'id' && name !== 'record_id')
        .map(
          ({ name }) =>
            `SELECT ${quoteName(String(name))} AS text FROM ${quoteName(table)}
             WHERE ${isInWorkspace ? 'workspace_id = :workspaceId' : ':workspaceId IS NOT NULL'}
             ${table === 'changes' ? `AND NOT ${isAboutItself}` : ''}`,
        );
    });
