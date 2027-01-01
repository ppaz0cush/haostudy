import {
  COLLECTION_NAMES,
  drawingOf,
  emptyDrawingFor,
  idsIn,
  isSame,
  repairReferences,
  summarizeResults,
  summarizeReviews,
  textFieldsOf,
  type Board,
  type CollectionName,
  type EntityChange,
  type Id,
  type PracticeResult,
  type QuestionReview,
} from '@/domain';
import { currentSchemaVersion, type Position } from '@/contract';
import { API_BASE } from '@/shared/config/space';
import { UI } from '@/shared/config/ui-config';
import { keepBelongings, mentions } from './belongings';
import { isDocumentKnown, receiveDocument } from './documents';
import { isDrawingKnown, receiveDrawing, replaceLostDrawing } from './drawings';
import { applyEntityChanges, createRecordingTx, useEntities } from './entity-store';
import {
  WorkspaceReplacedError,
  type FoundChange,
  type RemoteChange,
  type RemoteDelta,
  type SaveResult,
  type StorageChange,
  type UnsavedChange,
} from './gateway/types';
import { noteContact } from './leads';
import { noteReceived, noteSaved } from './mentions';
import { recognizeOwn, reconcile } from './merge';
import { connectHandlers, getGateway, persistence } from './persistence';
import { publish } from './publish';
import { keyOf } from './record-key';

/**
 * Only tabs with the same version of the data format talk to each other: one that was opened before an update could not show
 * the records of the new version. It hears from the server that it has to be loaded again. Each workspace has a channel of its own.
 */
const CHANNEL = `haostudy-sync-${currentSchemaVersion()}${API_BASE}`;

type Message = { workspaceId: string } &
  /** Saves another request for tabs that know everything up to `previous`. */
  (
    | { type: 'saved'; previous: Position; position: Position; changes: FoundChange[] }
    | { type: 'replaced' }
  );

let workspaceId = '';
/** This tab knows everything that has happened up to here. It only changes within `persistence.exclusive`. */
let position: Position = { revision: 0, head: '' };
let channel: BroadcastChannel | null = null;
let onReplaced = () => {};
/** All data was replaced since. */
let isLate = false;

export const currentPosition = (): Position => position;
export const currentWorkspaceId = (): string => workspaceId;

/** Keeps this tab, other tabs and other computers up to date from now on. */
export function startSync(
  workspace: { id: string; position: Position },
  handlers: { onReplaced: () => void },
): void {
  ({ id: workspaceId, position } = workspace);
  ({ onReplaced } = handlers);
  connectHandlers({ save, catchUp, repair, onWorkspaceReplaced: onReplaced });

  channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.workspaceId !== workspaceId) {
      if (data.type === 'replaced') onReplaced();
    } else if (data.type === 'saved') void orLater(persistence.exclusive(() => receive(data)));
  };

  const isVisible = () => document.visibilityState === 'visible';
  setInterval(() => isVisible() && void checkNow(), UI.checkInterval);
  document.addEventListener('visibilitychange', () => isVisible() && void checkNow());
  window.addEventListener('focus', () => void checkNow());
  window.addEventListener('online', () => void persistence.flush().then(checkNow));
}

/** What this tab has not saved yet belongs to the data that was put aside, so that is where it goes. */
export async function finishLate(): Promise<void> {
  // A save that is running does not know yet.
  await persistence.pause();
  isLate = true;
  persistence.resume();
  await persistence.flush();
  await persistence.pause();
}

/** Tells other tabs that the workspace with this id is the current one now. */
export const announceReplacement = (id: string): void =>
  channel?.postMessage({ type: 'replaced', workspaceId: id } satisfies Message);

/** For what happens again soon anyway, when the server is not reachable. */
async function orLater(task: Promise<unknown>): Promise<void> {
  try {
    await task;
  } catch (error) {
    if (error instanceof WorkspaceReplacedError) onReplaced();
    else console.warn(error);
  }
}

let checking: Promise<boolean> | null = null;
/**
 * Shows what others have saved in the meantime. Fails when nobody can tell. False when the page is loaded again
 * instead, and shows what is old until then.
 */
export function check(): Promise<boolean> {
  checking ??= persistence
    .exclusive(async () => {
      const delta = await getGateway().fetchChanges(workspaceId, position);
      await catchUp(delta);
      return delta !== null;
    })
    .finally(() => (checking = null));
  return checking;
}

/** The same for what decides what is deleted, and must not go on with anything old. */
export async function checkOrFail(): Promise<void> {
  if (await check()) return;
  throw new Error('Too much has changed elsewhere, so this page is loaded again.');
}

/** The same for when nothing depends on it. */
export const checkNow = (): Promise<void> => orLater(check());

async function save(
  id: string,
  changes: readonly UnsavedChange[],
  lost: readonly UnsavedChange[],
): Promise<SaveResult> {
  const previous = position;
  const unseen = await findUnseen(changes);
  if (unseen.length > 0) return { type: 'behind', delta: { position, changes: unseen } };
  const batch = { id, workspaceId, since: previous, changes, lost, isLate };
  const result = await getGateway().save(batch);
  if (result.type !== 'saved') return result;
  position = result.position;
  const saved = changes
    .filter(({ table }) => table !== 'attachments')
    .map(
      ({ table, id: recordId, value }) =>
        ({ table, id: recordId, value, batch: id }) as FoundChange,
    );
  channel?.postMessage({
    type: 'saved',
    workspaceId,
    previous,
    position,
    changes: saved,
  } satisfies Message);
  noteSaved(changes);
  return result;
}

/**
 * Documents that exist although a change creates them. This tab only learns the names of documents that it does not
 * show, so it may be up to date and still not know the text that it is about to replace: when loading it has failed,
 * or when somebody else has started to write about the same concept.
 */
async function findUnseen(changes: readonly UnsavedChange[]): Promise<FoundChange[]> {
  const created = changes.filter(
    ({ table, value, base }) => table === 'documents' && value && !base,
  );
  if (created.length === 0) return [];
  const found = await getGateway().findRecords(workspaceId, created);
  return found.filter(({ value }) => value !== null);
}

async function receive(message: Message & { type: 'saved' }): Promise<void> {
  if (message.position.revision <= position.revision) return;
  // A message can get lost, for example while the browser had frozen this tab.
  const isNext = isSame(message.previous, position);
  await catchUp(isNext ? message : await getGateway().fetchChanges(workspaceId, position));
}

/**
 * Shows what others have saved, and merges it with what is not saved here. All or nothing: this tab must not claim
 * to know a change that it could not load, because its next save would undo it. Call it within `exclusive`.
 */
async function catchUp(delta: RemoteDelta | null): Promise<void> {
  if (!delta) return startOver();
  const loaded = await loadNeeded(delta.changes);
  // From here on nothing may wait, or the user could change something in between.
  const found = delta.changes.flatMap((change): FoundChange[] => {
    const complete = change.value === undefined ? loaded.get(keyOf(change)) : change;
    return complete ? [complete as FoundChange] : [];
  });
  const merged = found.map((change) => mergeUnsaved(change));
  const isAlone = persistence.pending().length === 0;
  show(merged.map(({ apply }) => apply()));
  keepBelongings(merged.flatMap(({ overruled }) => overruled));
  if (!isAlone) fitTogether([...persistence.pending(), ...found]);
  ({ position } = delta);
  noteReceived(delta.changes);
  noteContact();
}

/** Documents and drawings that this tab shows or has changed. The others are loaded when they are opened. */
async function loadNeeded(changes: readonly RemoteChange[]): Promise<Map<string, FoundChange>> {
  const loaded = new Map<string, FoundChange>();
  const isNeeded = ({ table, id }: RemoteChange) =>
    persistence.get(table, id) !== undefined ||
    (table === 'documents' && isDocumentKnown(id)) ||
    (table === 'drawings' && isDrawingKnown(id));
  for (;;) {
    // The user may open another one while they are loaded.
    const missing = changes.filter(
      (change) => change.value === undefined && !loaded.has(keyOf(change)) && isNeeded(change),
    );
    if (missing.length === 0) return loaded;
    const found = await getGateway().findRecords(workspaceId, missing);
    for (const change of found) loaded.set(keyOf(change), change);
  }
}

/**
 * Combines a stored record with the unsaved change to it, if there is one. Calculates everything first, so that a
 * record that cannot be combined leaves nothing half done. `apply` returns what to show, and `overruled` has the change
 * if it was a deletion of something that stays (`keepBelongings`).
 */
export function mergeUnsaved(
  found: FoundChange,
  local = persistence.get(found.table, found.id),
): { apply: () => StorageChange; overruled: UnsavedChange[] } {
  if (!local) return { apply: () => found, overruled: [] };
  const { table, id } = found;
  const own = recognizeOwn(local, found);
  const { value, last, lost } = reconcile(own, found.value);
  return {
    overruled: !own.value && value ? [own] : [],
    apply() {
      if (lost) persistence.noteLost(lost);
      if (isSame(value, found.value) && !last) persistence.drop(table, id);
      else {
        const base = found.value ?? undefined;
        persistence.rebase({ ...own, value, last, base } as UnsavedChange);
      }
      return { table, id, value } as StorageChange;
    },
  };
}

const isCollection = (table: string): table is CollectionName =>
  (COLLECTION_NAMES as readonly string[]).includes(table);

export function show(changes: readonly StorageChange[]): void {
  const entityChanges: Pick<EntityChange, 'collection' | 'id' | 'after'>[] = [];
  for (const { table, id, value } of changes) {
    if (table === 'documents') receiveDocument(id, value);
    else if (table === 'drawings') receiveDrawing(id, value);
    else if (isCollection(table)) {
      entityChanges.push({ collection: table, id, after: value ?? undefined } as EntityChange);
    }
  }
  if (entityChanges.length > 0) applyEntityChanges(entityChanges);
}

/** Makes records that were combined follow the rules again. What that changes is saved like any other change. */
export function fitTogether(records: readonly { table: string; id: Id }[]): void {
  const refs = records.flatMap(({ table, id }) =>
    isCollection(table) ? [{ collection: table, id }] : [],
  );
  const tx = createRecordingTx();
  repairReferences(tx, refs);
  for (const id of findRated(refs)) summarizeReviews(tx, id);
  summarizeResults(tx, [...findPracticed(refs)]);
  const changes = tx.changes().filter(({ before, after }) => !isSame(before, after));
  for (const [cause, group] of Map.groupBy(changes, ({ before }) => findCause(before))) {
    publish(group, cause);
  }
}

/** The deletion that waits here and takes away what the record needs. Both have to return from the trash together. */
const findCause = (record: object | undefined): string | undefined =>
  persistence
    .pending()
    .find(({ id, value, step }) => !value && step && mentions(record, new Set([id])))?.step;

/**
 * Questions whose reviews have to be counted again, because both versions of them may count the same review. A
 * question can also be as it is stored although one of its reviews is not: the review was taken back, or came back,
 * while an answer of the server was lost.
 */
function findRated(refs: readonly { collection: CollectionName; id: Id }[]): Set<Id> {
  const ids = refs.flatMap(({ collection, id }) => {
    const unsaved = persistence.get(collection, id);
    if (unsaved?.table === 'questions') return [id];
    if (unsaved?.table !== 'questionReviews') return [];
    const review = unsaved.value ?? unsaved.last ?? unsaved.base;
    return (review as QuestionReview | undefined)?.questionId ?? [];
  });
  return new Set(ids);
}

/** The same for the results of concepts. */
function findPracticed(refs: readonly { collection: CollectionName; id: Id }[]): Set<Id> {
  const ids = refs.flatMap(({ collection, id }) => {
    const unsaved = persistence.get(collection, id);
    if (unsaved?.table === 'concepts') return [id];
    if (unsaved?.table !== 'practiceResults') return [];
    const result = unsaved.value ?? unsaved.last ?? unsaved.base;
    return (result as PracticeResult | undefined)?.conceptId ?? [];
  });
  return new Set(ids);
}

/** The server cannot tell what has changed, so the page is loaded again. Unsaved changes are merged after that. */
function startOver(): void {
  if (!persistence.secure()) {
    throw new Error(
      'Everything has to be loaded again, but this browser has no space to keep the unsaved changes until then',
    );
  }
  void persistence.pause();
  window.location.reload();
}

/** Undo can bring back a concept or board whose text or drawing was deleted for good in the meantime. */
async function repair({ table, id, value }: UnsavedChange): Promise<StorageChange['value'] | null> {
  if (!isCollection(table) || !value) return null;
  if (table === 'boards') return (await replaceDrawing(value)) ? value : null;
  const lost: string[] = [];
  for (const field of textFieldsOf(table)) {
    const [documentId] = idsIn(value, field);
    if (!documentId || persistence.get('documents', documentId)?.value) continue;
    if (!(await getGateway().getContent('documents', documentId))) lost.push(field);
  }
  // The user may have changed it while this was looked up.
  if (lost.length === 0 || useEntities.getState()[table].get(id) !== value) return null;
  const without = Object.fromEntries(lost.map((field) => [field, null]));
  const repaired = { ...value, ...without } as StorageChange['value'];
  show([{ table, id, value: repaired } as StorageChange]);
  return repaired;
}

/** Returns whether it was necessary. */
async function replaceDrawing(board: Board): Promise<boolean> {
  const id = drawingOf(board);
  if (!id || persistence.get('drawings', id)?.value) return false;
  if (await getGateway().getContent('drawings', id)) return false;
  replaceLostDrawing(id, emptyDrawingFor(board));
  return true;
}
