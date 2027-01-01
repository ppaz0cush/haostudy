import type { TableName, WireRecords } from '@/contract';
import type { Id } from '@/domain';
import { ApiError } from '../http/errors';
import type { WorkingCopy } from './working-copy';

/** What programs call the records, in singular. */
export const NAMES = {
  concepts: 'concept',
  topics: 'topic',
  fields: 'field',
  choices: 'choice',
  folders: 'folder',
  tableViews: 'table view',
  relationships: 'line',
  relationshipTypes: 'kind of line',
  practiceResults: 'result',
  documents: 'document',
  drawings: 'drawing',
  attachments: 'file',
} as const satisfies Record<TableName, string>;

/** Where to find the ids of what does not exist under the given one. */
const LISTS: Record<TableName, string> = {
  concepts: 'GET /search finds concepts by their words',
  topics: 'GET /topics lists all',
  fields: 'GET /fields lists all',
  choices: 'GET /fields lists all with their choices',
  folders: 'GET /folders lists all',
  tableViews: 'GET /table-views lists all',
  relationships: 'GET /concepts/{id} lists the lines of a concept',
  relationshipTypes: 'GET /line-kinds lists all',
  practiceResults: 'GET /concepts/{id}/results lists those of a concept',
  documents: 'A document has the id of its concept, or the one that this names',
  drawings: 'GET /drawings lists all',
  attachments: 'GET /files lists all',
};

export const notFound = (table: TableName, id: Id): ApiError =>
  new ApiError('not_found', `There is no ${NAMES[table]} "${id}". ${LISTS[table]}`);

export function requireRecord<K extends TableName>(
  copy: WorkingCopy,
  table: K,
  id: Id,
): WireRecords[K] {
  const record = copy.get(table, id);
  if (!record) throw notFound(table, id);
  return record;
}

/** Everything that a request refers to has to exist. `field` tells the caller which of the ids is wrong. */
export function requireReferences(
  copy: WorkingCopy,
  table: TableName,
  field: string,
  ids: readonly Id[] | undefined,
): void {
  const missing = ids?.find((id) => !copy.get(table, id));
  if (missing === undefined) return;
  throw new ApiError(
    'inconsistent',
    `${field}: there is no ${NAMES[table]} "${missing}". ${LISTS[table]}`,
  );
}
