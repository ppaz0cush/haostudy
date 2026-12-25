import { describe, expect, it } from 'vitest';
import { createRecordingTx } from '@/data/entity-store';
import type { WorkspaceCollections } from '@/contract';
import { generateMockWorkspace } from '@/mock-data/generate';
import { COLLECTION_NAMES, idsInUse, repairReferences, type CollectionName, type Id } from '.';

/** A list or a property of a kind of record in which it names other records, with an example. */
interface Reference {
  collection: CollectionName;
  field: string;
  target: CollectionName;
  /** The record that has it, and the one that it names. */
  id: Id;
  named: Id;
}

/** The content of a filter may be about something that is gone. A board that hides a connection does not need it. */
const NEEDS_NOTHING = ['savedViews filter', 'boards hiddenRelationshipIds'];

const { collections } = generateMockWorkspace();
const board = collections.boards.find(({ hiddenRelationshipIds }) => !hiddenRelationshipIds.length);
board!.hiddenRelationshipIds = [collections.relationships[0]!.id];

const homeOf = new Map<unknown, CollectionName>(
  COLLECTION_NAMES.flatMap((name) => collections[name].map(({ id }) => [id, name] as const)),
);

const valuesIn = (value: unknown): unknown[] =>
  typeof value === 'object' && value !== null ? Object.values(value).flatMap(valuesIn) : [value];

/** Found in the data and not written down here, so that nobody has to remember a new one. */
const references = COLLECTION_NAMES.flatMap((collection) => {
  const found = new Map<string, Reference>();
  for (const record of collections[collection]) {
    for (const [field, value] of Object.entries(record)) {
      const named = valuesIn(value).find((id) => id !== record.id && homeOf.has(id)) as Id;
      if (!named || found.has(field)) continue;
      found.set(field, { collection, field, target: homeOf.get(named)!, id: record.id, named });
    }
  }
  return [...found.values()];
}).filter(({ collection, field }) => `${collection} ${field}` !== 'savedViews filter');

const stateOf = (records: Partial<WorkspaceCollections>) =>
  Object.fromEntries(
    COLLECTION_NAMES.map((name) => [
      name,
      new Map((records[name] ?? []).map((record) => [record.id, record])),
    ]),
  ) as unknown as Parameters<typeof createRecordingTx>[0];

const recordOf = ({ collection, id }: Reference) => ({
  [collection]: collections[collection].filter((record) => record.id === id),
});

describe('a record that names another one', () => {
  it('is found in the demo content for every kind of reference', () => {
    expect(references.map(({ collection, field }) => `${collection}.${field}`).toSorted()).toEqual([
      'boardNodes.boardId',
      'boardNodes.conceptId',
      'boards.hiddenRelationshipIds',
      'boards.topicIds',
      'concepts.topicIds',
      'questionReviews.questionId',
      'questions.conceptIds',
      'questions.topicIds',
      'relationships.sourceId',
      'relationships.targetId',
      'relationships.typeId',
      'topics.fundamentalConceptIds',
    ]);
  });

  it.each(
    references.filter(
      (reference) => !NEEDS_NOTHING.includes(`${reference.collection} ${reference.field}`),
    ),
  )('keeps it from being taken away by undo: $collection, $field', (reference) => {
    const tx = createRecordingTx(stateOf(recordOf(reference)));
    expect(idsInUse(tx, new Set())).toContain(reference.named);
    expect(idsInUse(tx, new Set([reference.id]))).not.toContain(reference.named);
  });

  it.each(references)(
    'does not name it any more when it is gone: $collection, $field',
    ({ collection, field, target, id, named }) => {
      const tx = createRecordingTx(stateOf(collections));
      tx.remove(target, named);
      repairReferences(tx, [{ collection, id }]);
      const left = tx.get(collection, id);
      expect(valuesIn((left as object | undefined)?.[field as never])).not.toContain(named);
    },
  );
});
