import type { Id } from '../entities';
import type { CollectionName, Tx } from '../transaction';
import type { RecordRef } from './created';

const OWNERS: Partial<Record<CollectionName, readonly [field: string, owner: CollectionName][]>> = {
  relationships: [
    ['sourceId', 'concepts'],
    ['targetId', 'concepts'],
  ],
  boardFrames: [['boardId', 'boards']],
  boardNodes: [
    ['boardId', 'boards'],
    ['conceptId', 'concepts'],
  ],
  questionReviews: [['questionId', 'questions']],
  attempts: [['questionId', 'questions']],
  choices: [['fieldId', 'fields']],
  tableViews: [['folderId', 'folders']],
  practiceResults: [['conceptId', 'concepts']],
};

/** What a record cannot exist without, as far as it is gone. */
export const missingOwnersOf = (
  now: Pick<Tx, 'get'>,
  collection: CollectionName,
  record: object,
): RecordRef[] =>
  (OWNERS[collection] ?? []).flatMap(([field, owner]) => {
    const id = (record as Record<string, Id>)[field]!;
    return now.get(owner, id) ? [] : { collection: owner, id };
  });
