import type { ContentTable, ContentVersions, DrawingThen, StoredRecords } from '@/contract';
import {
  documentIdFor,
  type CollectionName,
  type DrawingContent,
  type Id,
  type TextCollection,
} from '@/domain';
import { getCachedDrawing, reserveDrawing, restoreDrawing } from './drawings';
import { useEntities } from './entity-store';
import type { RecordStates } from './gateway/history';
import { getGateway, persistence } from './persistence';
import { checkNow } from './sync';

const history = () => getGateway().history;

/** What has a text of its own. */
export type TextOwner = {
  collection: TextCollection;
  id: Id;
};

/** The text of a concept, question, attempt or template. The id follows from the owner, even when it does not know its text any more. */
export function textIdOf({ collection, id }: TextOwner): Id {
  const state = useEntities.getState();
  const known =
    collection === 'questions'
      ? state.questions.get(id)?.answerDocumentId
      : state[collection].get(id)?.documentId;
  return known ?? documentIdFor(id);
}

/** The versions of a text or drawing. What this tab has just written is the present one. */
export async function readVersions(table: ContentTable, id: Id): Promise<ContentVersions> {
  await persistence.flush();
  return history().readVersions(table, id);
}

export const readVersion = <K extends ContentTable>(
  table: K,
  id: Id,
  revision: number,
): Promise<StoredRecords[K]> => history().readVersion(table, id, revision);

/** Earlier states of the fields of a record, latest first. Pass `next` of the page before to go on. */
export async function readHistory<K extends CollectionName>(
  collection: K,
  id: Id,
  before?: number,
): Promise<RecordStates<K>> {
  await persistence.flush();
  return history().readHistory(collection, id, before);
}

/** How the drawings of a page were when it had this earlier text. */
export const readDrawingsThen = (owner: TextOwner, revision: number): Promise<DrawingThen[]> =>
  history().readDrawingsThen(textIdOf(owner), revision);

/**
 * Brings back an earlier text with its drawings as they were at that time. The server does it in one step, and what was there becomes a version. Fails when something of it is not saved yet, or while
 * somebody has one of the drawings open, because a drawing is only saved as a whole. Returns how to undo it; undefined when there was no text before, or the same one.
 */
export async function restorePage(
  owner: TextOwner,
  revision: number,
): Promise<(() => Promise<void>) | undefined> {
  const id = textIdOf(owner);
  const goTo = async (wanted: number): Promise<number | null> => {
    const drawings = await readDrawingsThen(owner, wanted);
    const changing = drawings.flatMap((drawing) => (drawing.revision === null ? [] : drawing.id));
    return withReserved(changing, async () => {
      await secure('documents', id);
      for (const drawingId of changing) await secure('drawings', drawingId);
      const { before } = await history().restorePage(id, wanted);
      await checkNow();
      return before;
    });
  };
  const before = await goTo(revision);
  return before === null ? undefined : async () => void (await goTo(before));
}

/** Runs something while nobody can draw in these. */
async function withReserved<T>(ids: readonly Id[], run: () => Promise<T>): Promise<T> {
  const releases: (() => void)[] = [];
  try {
    for (const id of ids) {
      const release = await reserveDrawing(id);
      if (!release) throw new Error(OPEN_ELSEWHERE);
      releases.push(release);
    }
    return await run();
  } finally {
    for (const release of releases) release();
  }
}

const OPEN_ELSEWHERE = 'One of its drawings is open in another tab. Close it there first.';

/** The same for a single drawing. */
export async function restoreDrawingVersion(
  id: Id,
  revision: number,
): Promise<() => Promise<void>> {
  const { content } = await readVersion('drawings', id, revision);
  const present = await exchangeDrawing(id, content);
  return async () => {
    await exchangeDrawing(id, present);
  };
}

/** Returns what the drawing contained before. */
async function exchangeDrawing(id: Id, content: DrawingContent): Promise<DrawingContent> {
  const release = await reserveDrawing(id);
  if (!release) throw new Error('This drawing is open in another tab. Close it there first.');
  try {
    await secure('drawings', id);
    const present = getCachedDrawing(id);
    if (!present) throw new Error('The present drawing could not be loaded.');
    restoreDrawing(id, content);
    return present.content;
  } finally {
    release();
  }
}

/** The server can only keep a version of what it knows. */
async function secure(table: ContentTable, id: Id): Promise<void> {
  await checkNow();
  await persistence.flush();
  if (persistence.get(table, id)) {
    throw new Error(
      'Your latest changes are not saved yet and would be lost. Try again when they are.',
    );
  }
}
