import { beforeEach, describe, expect, it } from 'vitest';
import { createRecordingTx, replaceEntities, useEntities } from '@/data/entity-store';
import { emptySnapshot } from '@/data/snapshot';
import {
  COLLECTION_NAMES,
  deleteChoice,
  deleteConcepts,
  deleteField,
  deleteFolder,
  deleteRelationships,
  deleteRelationshipType,
  deleteTableView,
  deleteTopic,
  ensureFallbackRelationshipType,
  idsIn,
  idsInUse,
  linkFieldsOf,
  repairReferences,
  takeBackResult,
  TYPE_FIELD_ID,
  type CollectionName,
  type Id,
  type Tx,
} from '.';

/** One record of every kind, which needs all the others that it can need. */
const linked = Object.fromEntries(
  COLLECTION_NAMES.map((collection) => {
    const links = linkFieldsOf(collection).map(([field, target]) => [
      field,
      field.endsWith('Ids') ? [target] : target,
    ]);
    return [collection, [{ id: collection, ...Object.fromEntries(links) }]];
  }),
);
// The type of a concept is a choice of this field, which nobody can delete.
linked['fields']!.push({ id: TYPE_FIELD_ID });
linked['choices'] = [
  { id: 'choices', fieldId: TYPE_FIELD_ID },
  { id: 'another', fieldId: 'fields' },
];

const DELETE: Record<CollectionName, (tx: Tx, id: Id) => void> = {
  topics: deleteTopic,
  concepts: (tx, id) => deleteConcepts(tx, [id]),
  relationshipTypes: deleteRelationshipType,
  relationships: (tx, id) => deleteRelationships(tx, [id]),
  fields: deleteField,
  choices: deleteChoice,
  folders: deleteFolder,
  tableViews: deleteTableView,
  practiceResults: takeBackResult,
};

const findBroken = (tx: Tx): string[] =>
  COLLECTION_NAMES.flatMap((collection) =>
    linkFieldsOf(collection).flatMap(([field, target]) =>
      tx
        .list(collection)
        .flatMap((record) => idsIn(record, field))
        .filter((id) => !tx.get(target, id))
        .map((id) => `${collection}.${field} refers to ${id}, which does not exist`),
    ),
  );

beforeEach(() => {
  replaceEntities({ ...emptySnapshot().collections, ...linked });
});

describe('nothing refers to something that does not exist', () => {
  const start = () => {
    const tx = createRecordingTx(useEntities.getState());
    ensureFallbackRelationshipType(tx);
    expect(findBroken(tx)).toEqual([]);
    return tx;
  };

  it.each(COLLECTION_NAMES)('after deleting something in %s', (collection) => {
    const tx = start();
    DELETE[collection](tx, collection);
    expect(tx.get(collection, collection)).toBeUndefined();
    expect(findBroken(tx)).toEqual([]);
  });

  it.each(COLLECTION_NAMES)('after another computer has deleted something in %s', (collection) => {
    const tx = start();
    tx.remove(collection, collection);
    repairReferences(
      tx,
      COLLECTION_NAMES.flatMap((name) => tx.list(name).map(({ id }) => ({ collection: name, id }))),
    );
    expect(findBroken(tx)).toEqual([]);
  });
});

describe('undo does not take away what a record needs', () => {
  const needed = COLLECTION_NAMES.flatMap((collection) =>
    linkFieldsOf(collection).map(([field, target]) => ({ collection, field, target })),
  );

  it.each(needed)('$collection.$field', ({ collection, field, target }) => {
    const record = { id: collection, [field]: field.endsWith('Ids') ? [target] : target };
    replaceEntities({ ...emptySnapshot().collections, [collection]: [record] });
    const tx = createRecordingTx(useEntities.getState());
    expect(idsInUse(tx, new Set(), false)).toContain(target);
    expect(idsInUse(tx, new Set([collection]), false)).not.toContain(target);
  });
});
