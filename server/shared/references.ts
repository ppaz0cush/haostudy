import type { TableName, WireRecords } from '@/contract';
import type { Id, SubpageScope } from '@/domain';
import { ApiError } from '../http/errors';
import type { WorkingCopy } from './working-copy';

/** What programs call the records, in singular. */
export const NAMES = {
  topics: 'topic',
  subpages: 'subpage',
  concepts: 'concept',
  relationshipTypes: 'connection kind',
  relationships: 'connection',
  boards: 'board',
  boardFrames: 'frame',
  boardNodes: 'node',
  questions: 'question',
  questionReviews: 'review',
  attempts: 'attempt',
  savedViews: 'view',
  templates: 'template',
  documents: 'document',
  drawings: 'drawing',
  attachments: 'file',
  fields: 'field',
  choices: 'choice',
  folders: 'folder',
  tableViews: 'table view',
  practiceResults: 'result',
} as const satisfies Record<TableName, string>;

/** Where to find the ids of what does not exist under the given one. */
const LISTS: Record<TableName, string> = {
  topics: 'GET /topics lists all',
  subpages: 'GET /subpages lists all',
  concepts: 'GET /search finds concepts by their words',
  relationshipTypes: 'GET /connection-kinds lists all',
  relationships: 'GET /concepts/{id} lists the connections of a concept',
  boards: 'GET /boards lists all',
  boardFrames: 'GET /boards/{id} lists the frames of a board',
  boardNodes: 'GET /boards/{id} lists the nodes of a board',
  questions: 'GET /search finds questions by their words',
  questionReviews: 'GET /questions/{id} lists the reviews of a question',
  attempts: 'GET /questions/{id}/attempts lists the attempts at a question',
  savedViews: 'GET /views lists all',
  templates: 'GET /templates lists all',
  documents:
    'A document has the id of its concept, question, attempt or template, or the one that these name',
  drawings: 'GET /drawings lists all',
  attachments: 'GET /files lists all',
  fields: 'The app shows all of them',
  choices: 'The app shows all of them',
  folders: 'The app shows all of them',
  tableViews: 'The app shows all of them',
  practiceResults: 'The app shows them at their concept',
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

/** A question can only be on a subpage of Questions, and so on. */
export function requireSubpages(
  copy: WorkingCopy,
  scope: SubpageScope,
  ids: readonly Id[] | undefined,
  field = 'body.subpageIds',
): void {
  requireReferences(copy, 'subpages', field, ids);
  const wrong = ids?.find((id) => copy.get('subpages', id)?.scope !== scope);
  if (wrong === undefined) return;
  throw new ApiError(
    'inconsistent',
    `${field}: the subpage "${wrong}" is not for ${scope}. ${LISTS.subpages}, and \`of\` says what each is for`,
  );
}
