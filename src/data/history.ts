import type { ContentTable, ContentVersions, StoredRecords } from '@/contract';
import {
  documentIdFor,
  updateAttempt,
  updateConcepts,
  updateQuestions,
  updateTemplate,
  type CollectionName,
  type DrawingContent,
  type Id,
} from '@/domain';
import { getCachedDocument, loadDocument, replaceDocument, saveDocument } from './documents';
import { getCachedDrawing, reserveDrawing, restoreDrawing } from './drawings';
import { useEntities } from './entity-store';
import type { RecordStates } from './gateway/history';
import { getGateway, persistence } from './persistence';
import { readContent } from './read-content';
import { checkNow } from './sync';
import { transact } from './transactions';

const history = () => getGateway().history;

/** What has a text of its own. */
export type TextOwner = {
  collection: 'attempts' | 'concepts' | 'questions' | 'templates';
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

/**
 * Puts an earlier text in the place of the present one, which becomes a version itself. Fails when the present text
 * cannot be loaded or saved, because then there would be no way back. Returns how to undo it.
 */
export async function restoreText(owner: TextOwner, revision: number): Promise<() => void> {
  const id = textIdOf(owner);
  const { blocks } = await readVersion('documents', id, revision);
  await secure('documents', id);
  const stored = await readContent('documents', id);
  await loadDocument(id);
  const present = getCachedDocument(id);
  if (stored && !present) throw new Error('The present text could not be loaded.');
  replaceDocument(id, blocks);
  link(owner, id);
  return () => saveDocument(id, present?.blocks ?? [], blocks);
}

/** Like `restoreText`. Fails also while somebody has the drawing open, because a drawing is only saved as a whole. */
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

/** A concept that lost its text, for example because its last undo came too late, gets it back this way. */
function link({ collection, id }: TextOwner, documentId: Id): void {
  const { attempts, concepts, questions, templates } = useEntities.getState();
  if (collection === 'concepts' && concepts.get(id)?.documentId === null) {
    transact({ label: 'Write document', undoable: false }, (tx) =>
      updateConcepts(tx, [id], { documentId }),
    );
  }
  if (collection === 'questions' && questions.get(id)?.answerDocumentId === null) {
    transact({ label: 'Write answer', undoable: false }, (tx) =>
      updateQuestions(tx, [id], { answerDocumentId: documentId }),
    );
  }
  if (collection === 'attempts' && attempts.get(id)?.documentId === null) {
    transact({ label: 'Write attempt', undoable: false }, (tx) =>
      updateAttempt(tx, id, { documentId }),
    );
  }
  if (collection === 'templates' && templates.get(id)?.documentId === null) {
    transact({ label: 'Write template', undoable: false }, (tx) =>
      updateTemplate(tx, id, { documentId }),
    );
  }
}
