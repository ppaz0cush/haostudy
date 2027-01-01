import {
  MAX_RECORD_BYTES,
  type ContentTable,
  type WorkspaceCollections,
  type WorkspaceSnapshot,
} from '@/contract';
import {
  COLLECTION_NAMES,
  ensureFallbackRelationshipType,
  idsIn,
  repairReferences,
  textFieldsOf,
  PERMANENT_IDS,
  STARTING_RECORDS,
  type CollectionName,
  type Collections,
  type Concept,
  type Drawing,
  type Id,
  type RichDocument,
  type Space,
} from '@/domain';
import { SPACE } from '@/shared/config/space';
import { createRecordingTx, type EntityState } from './entity-store';
import { toWire } from './server/wire';

/**
 * Makes a snapshot fit to the rules of the database, which refuses records that are too large or refer to something that
 * does not exist. `repairs` says what was changed, in
 * words for the user.
 */
export function fitSnapshot(
  complete: WorkspaceSnapshot,
  space: Space = SPACE,
): {
  snapshot: WorkspaceSnapshot;
  repairs: string[];
} {
  const { snapshot, tooLarge } = withoutTooLarge(complete);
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
  const { fields, choices } = STARTING_RECORDS[space];
  for (const [collection, records] of [
    ['fields', fields],
    ['choices', choices],
  ] as const) {
    for (const record of records) {
      if (PERMANENT_IDS.includes(record.id) && !tx.get(collection, record.id)) {
        tx.put(collection, record);
      }
    }
  }
  repairReferences(
    tx,
    COLLECTION_NAMES.flatMap((collection) =>
      snapshot.collections[collection].map(({ id }) => ({ collection, id })),
    ),
  );
  const documents = new Set(snapshot.documents.map(({ id }) => id));
  const known = new Set(complete.documents.map(({ id }) => id));
  const lostBefore: string[] = [];
  for (const { collection, field, record } of listTextFields(snapshot)) {
    const [missing] = idsIn(record, field).filter((id) => !documents.has(id));
    if (!missing) continue;
    if (!known.has(missing)) lostBefore.push(record.title);
    tx.update(collection, record.id, { [field]: null });
  }

  const changes = tx.changes();
  const removed = (collection: CollectionName) =>
    changes.filter((change) => change.collection === collection && !change.after).length;
  const retyped = changes.filter(
    ({ collection, before, after }) => collection === 'relationships' && before && after,
  ).length;
  const repairs = [
    ...tooLarge,
    describe(removed('relationships'), 'line', 'to a concept that does not exist', 'left out'),
    describe(retyped, 'line', 'of a kind that does not exist', 'made “related to”'),
    describe(removed('choices'), 'choice', 'of a field that does not exist', 'left out'),
    describe(removed('tableViews'), 'table view', 'in a folder that does not exist', 'left out'),
    describe(removed('practiceResults'), 'result', 'of a concept that does not exist', 'left out'),
    describe(
      changes.filter(
        ({ before, after }) =>
          before && after && (lacksIds(before, after) || isMoved(before, after)),
      ).length,
      'record',
      'with a reference to something that does not exist',
      'corrected',
    ),
    ...lostBefore.map((title) => `“${title}” had lost its text already`),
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

/** Every record that can have a text, once for each. */
const listTextFields = ({ collections }: WorkspaceSnapshot) =>
  COLLECTION_NAMES.flatMap((collection) =>
    textFieldsOf(collection).flatMap((field) =>
      (collections[collection] as readonly Concept[]).map((record) => ({
        collection,
        field,
        record,
      })),
    ),
  );

/** One record that is too large must not keep everything else from being imported. */
function withoutTooLarge(snapshot: WorkspaceSnapshot) {
  const ownerOf = (documentId: Id | undefined) =>
    listTextFields(snapshot).find(({ field, record }) => idsIn(record, field)[0] === documentId)
      ?.record;
  const showing = (id: Id) =>
    snapshot.documents.find(({ blocks }) => JSON.stringify(blocks).includes(`"${id}"`))?.id;
  const tooLarge: string[] = [];
  const fits = (table: ContentTable, record: RichDocument | Drawing) => {
    const { size } = new Blob([JSON.stringify(toWire(table, record))]);
    if (size <= MAX_RECORD_BYTES) return true;
    const isText = table === 'documents';
    const title = ownerOf(isText ? record.id : showing(record.id))?.title ?? record.id;
    tooLarge.push(
      `${isText ? 'The text' : 'A drawing'} of “${title}” has ${(size / 1e6).toFixed(1)} MB, more than the 1.9 MB that can be stored, and was left out`,
    );
    return false;
  };
  const drawings = snapshot.drawings.filter((record) => fits('drawings', record));
  const documents = snapshot.documents.filter((record) => fits('documents', record));
  return { snapshot: { ...snapshot, documents, drawings }, tooLarge };
}

/** Whether a list of ids is shorter now, not counting ids that were in it twice. */
const lacksIds = (before: object, after: object): boolean =>
  Object.entries(before).some(([key, ids]) => {
    const kept: unknown = (after as Record<string, unknown>)[key];
    return Array.isArray(ids) && Array.isArray(kept) && ids.some((id) => !kept.includes(id));
  });

/** Whether a topic or folder is not in another one any more, or a concept has lost its type, because that is missing or does not fit. */
const isMoved = (before: object, after: object): boolean =>
  ['parentId', 'typeId'].some(
    (field) =>
      (before as Record<string, unknown>)[field] !== (after as Record<string, unknown>)[field],
  );

const describe = (count: number, what: string, which: string, done: string): string | null => {
  if (count <= 0) return null;
  const [first = '', ...rest] = what.split(' ');
  const noun = count === 1 ? what : [`${first}s`, ...rest].join(' ');
  return `${count} ${noun} ${which} ${count === 1 ? 'was' : 'were'} ${done}`;
};
