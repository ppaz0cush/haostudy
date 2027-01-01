import {
  MAX_RECORD_BYTES,
  type ContentTable,
  type WorkspaceCollections,
  type WorkspaceSnapshot,
} from '@/contract';
import {
  COLLECTION_NAMES,
  drawingOf,
  emptyDrawingFor,
  MINDMAP_FORMAT,
  ensureFallbackRelationshipType,
  idsIn,
  repairReferences,
  textFieldsOf,
  PERMANENT_IDS,
  STARTING_RECORDS,
  type Attempt,
  type Board,
  type CollectionName,
  type Collections,
  type Concept,
  type Drawing,
  type Id,
  type PracticeResult,
  type Question,
  type RichDocument,
} from '@/domain';
import { IS_WIKI, LINE_WORDS, SPACE } from '@/shared/config/space';
import { createRecordingTx, type EntityState } from './entity-store';
import { toWire } from './server/wire';

/**
 * Makes a snapshot fit to the rules of the database, which refuses records that are too large or refer to something that
 * does not exist. Data from the time before the server did not have to follow them. `repairs` says what was changed, in
 * words for the user.
 */
export function fitSnapshot(complete: WorkspaceSnapshot): {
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
  // The Wiki has no connections, and the server would refuse everything because of a kind of them.
  if (!IS_WIKI) {
    // An import that was interrupted only goes on with the same content, so nothing here may depend on the time.
    ensureFallbackRelationshipType(tx, snapshot.collections.concepts[0]?.createdAt);
  }
  if (SPACE === 'tech' || SPACE === 'life') {
    const { fields, choices } = STARTING_RECORDS[SPACE];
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
  const lostDrawings: string[] = [];
  for (const { collection, field, record } of listTextFields(snapshot)) {
    const [missing] = idsIn(record, field).filter((id) => !documents.has(id));
    if (!missing) continue;
    if (!known.has(missing)) lostBefore.push(titleOf(snapshot, record));
    tx.update(collection, record.id, { [field]: null });
  }

  // The version before mindmaps does not know what they are, and its backups do not say it.
  const formats = new Map(snapshot.drawings.map(({ id, content }) => [id, content.format]));
  for (const board of snapshot.collections.boards) {
    const format = formats.get(drawingOf(board) ?? '');
    const isMindmap = format === MINDMAP_FORMAT;
    if (format && isMindmap !== board.isMindmap) tx.update('boards', board.id, { isMindmap });
  }

  // An empty drawing in the place of a lost one, or the board would turn into a graph.
  const drawings = new Set(snapshot.drawings.map(({ id }) => id));
  const knownDrawings = new Set(complete.drawings.map(({ id }) => id));
  const replaced = snapshot.collections.boards.flatMap((board): Drawing[] => {
    const id = drawingOf(board);
    if (!id || drawings.has(id)) return [];
    if (!knownDrawings.has(id)) lostDrawings.push(board.name);
    const { createdAt, updatedAt } = board;
    return [
      { id, content: emptyDrawingFor(board), preview: null, conflicts: [], createdAt, updatedAt },
    ];
  });

  const changes = tx.changes();
  const removed = (collection: CollectionName) =>
    changes.filter((change) => change.collection === collection && !change.after).length;
  const retyped = changes.filter(
    ({ collection, before, after }) => collection === 'relationships' && before && after,
  ).length;
  const repairs = [
    ...tooLarge,
    describe(
      removed('relationships'),
      LINE_WORDS.one,
      'to a concept that does not exist',
      'left out',
    ),
    describe(retyped, LINE_WORDS.one, 'of a kind that does not exist', 'made “related to”'),
    describe(
      removed('boardNodes'),
      'place on a board',
      'that is taken or belongs to nothing',
      'left out',
    ),
    describe(removed('boardFrames'), 'frame', 'on a board that does not exist', 'left out'),
    describe(removed('questionReviews'), 'review', 'of a question that does not exist', 'left out'),
    describe(removed('attempts'), 'attempt', 'at a question that does not exist', 'left out'),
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
    ...lostDrawings.map(
      (name) => `The board “${name}” had lost its drawing already, and is empty now`,
    ),
  ].filter((repair) => repair !== null);
  return {
    snapshot: {
      ...snapshot,
      drawings: [...snapshot.drawings, ...replaced],
      collections: Object.fromEntries(
        COLLECTION_NAMES.map((name) => [name, tx.list(name)]),
      ) as unknown as WorkspaceCollections,
    },
    repairs,
  };
}

type WithText = Concept | Question | Attempt | PracticeResult;

/** Every record that can have a text, once for each. */
const listTextFields = ({ collections }: WorkspaceSnapshot) =>
  COLLECTION_NAMES.flatMap((collection) =>
    textFieldsOf(collection).flatMap((field) =>
      (collections[collection] as readonly WithText[]).map((record) => ({
        collection,
        field,
        record,
      })),
    ),
  );

/** An attempt is called like its question, and a result like its concept. */
const titleOf = ({ collections }: WorkspaceSnapshot, record: WithText | Board) => {
  if ('title' in record) return record.title;
  if ('name' in record) return record.name;
  const owner =
    'questionId' in record
      ? collections.questions.find(({ id }) => id === record.questionId)
      : collections.concepts.find(({ id }) => id === record.conceptId);
  return owner?.title ?? record.id;
};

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
    const owner =
      ownerOf(isText ? record.id : showing(record.id)) ??
      snapshot.collections.boards.find((board) => drawingOf(board) === record.id);
    const title = owner ? titleOf(snapshot, owner) : record.id;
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

/** Whether a subpage, topic, folder or node is not in another one or in its frame any more, or a concept has lost its type, because that is missing or does not fit. */
const isMoved = (before: object, after: object): boolean =>
  ['parentId', 'frameId', 'typeId'].some(
    (field) =>
      (before as Record<string, unknown>)[field] !== (after as Record<string, unknown>)[field],
  );

const describe = (count: number, what: string, which: string, done: string): string | null => {
  if (count <= 0) return null;
  const [first = '', ...rest] = what.split(' ');
  const noun = count === 1 ? what : [`${first}s`, ...rest].join(' ');
  return `${count} ${noun} ${which} ${count === 1 ? 'was' : 'were'} ${done}`;
};
