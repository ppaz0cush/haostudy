import type { WorkspaceCollections, WorkspaceSnapshot } from '@/contract';
import {
  COLLECTION_NAMES,
  ensureFallbackRelationshipType,
  repairReferences,
  type CollectionName,
  type Collections,
  type Id,
} from '@/domain';
import { createRecordingTx, type EntityState } from './entity-store';

/**
 * Makes a snapshot fit to the rules of the database, which refuses records that refer to something that does not
 * exist. Data from the time before the server did not have to follow them. `repairs` says what was changed, in
 * words for the user.
 */
export function fitSnapshot(snapshot: WorkspaceSnapshot): {
  snapshot: WorkspaceSnapshot;
  repairs: string[];
} {
  const state = Object.fromEntries(
    COLLECTION_NAMES.map((name) => [
      name,
      new Map<Id, Collections[CollectionName]>(
        snapshot.collections[name].map((record) => [record.id, record]),
      ),
    ]),
  ) as unknown as EntityState;
  const tx = createRecordingTx(state);
  // An import that was interrupted only goes on with the same content, so nothing here may depend on the time.
  ensureFallbackRelationshipType(tx, snapshot.collections.concepts[0]?.createdAt);
  repairReferences(
    tx,
    COLLECTION_NAMES.flatMap((collection) =>
      snapshot.collections[collection].map(({ id }) => ({ collection, id })),
    ),
  );
  const documents = new Set(snapshot.documents.map(({ id }) => id));
  const isMissing = (id: Id | null) => id !== null && !documents.has(id);
  const withoutDocument = [
    ...tx.list('concepts').filter(({ documentId }) => isMissing(documentId)),
    ...tx.list('questions').filter(({ answerDocumentId }) => isMissing(answerDocumentId)),
  ];
  for (const { id } of withoutDocument) {
    tx.update('concepts', id, { documentId: null });
    tx.update('questions', id, { answerDocumentId: null });
  }

  const changes = tx.changes();
  const removed = (collection: CollectionName) =>
    changes.filter((change) => change.collection === collection && !change.after).length;
  const retyped = changes.filter(
    ({ collection, before, after }) => collection === 'relationships' && before && after,
  ).length;
  const repairs = [
    describe(
      removed('relationships'),
      'connection',
      'to a concept that does not exist',
      'left out',
    ),
    describe(retyped, 'connection', 'of a kind that does not exist', 'made “related to”'),
    describe(
      removed('boardNodes'),
      'place on a board',
      'that is taken or belongs to nothing',
      'left out',
    ),
    describe(removed('questionReviews'), 'review', 'of a question that does not exist', 'left out'),
    describe(
      changes.filter(({ before, after }) => before && after && lacksIds(before, after)).length,
      'record',
      'with a reference to something that does not exist',
      'corrected',
    ),
    ...withoutDocument.map(({ title }) => `“${title}” had lost its text already`),
  ].filter((repair) => repair !== null);
  return {
    snapshot: {
      ...snapshot,
      collections: Object.fromEntries(
        COLLECTION_NAMES.map((name) => [name, tx.list(name)]),
      ) as unknown as WorkspaceCollections,
    },
    repairs,
  };
}

/** Whether a list of ids is shorter now, not counting ids that were in it twice. */
const lacksIds = (before: object, after: object): boolean =>
  Object.entries(before).some(([key, ids]) => {
    const kept: unknown = (after as Record<string, unknown>)[key];
    return Array.isArray(ids) && Array.isArray(kept) && ids.some((id) => !kept.includes(id));
  });

const describe = (count: number, what: string, which: string, done: string): string | null => {
  if (count <= 0) return null;
  const [first = '', ...rest] = what.split(' ');
  const noun = count === 1 ? what : [`${first}s`, ...rest].join(' ');
  return `${count} ${noun} ${which} ${count === 1 ? 'was' : 'were'} ${done}`;
};
