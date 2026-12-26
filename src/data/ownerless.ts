import {
  createConcept,
  createId,
  DRAWING_BLOCK,
  updateAttempt,
  updateConcepts,
  updateQuestions,
  type Id,
} from '@/domain';
import type { OwnerlessContent, OwnerlessList } from '@/contract';
import { saveDocument } from './documents';
import { useEntities } from './entity-store';
import { getGateway, persistence } from './persistence';
import { checkNow } from './sync';
import { transact } from './transactions';

/**
 * Texts and drawings that belong to nothing: a drawing that was removed from its text, or a text that a computer saved
 * very late. What this tab has changed a moment ago is considered.
 */
export async function readOwnerless(): Promise<OwnerlessList> {
  await persistence.flush();
  return getGateway().history.readOwnerless();
}

/**
 * Gives a text or drawing an owner again: the one it was written for if that has no other text by now, and otherwise
 * a new concept. Returns the owner, or the question of an attempt.
 */
export async function adoptOwnerless({
  table,
  id,
}: Pick<OwnerlessContent, 'table' | 'id'>): Promise<{
  collection: 'concepts' | 'questions';
  id: Id;
}> {
  await checkNow();
  const label = table === 'documents' ? 'Restore text' : 'Restore drawing';
  if (table === 'documents') {
    const { attempts, concepts, questions } = useEntities.getState();
    const ownerId = id.replace(/^doc_/, '');
    if (concepts.get(ownerId)?.documentId === null) {
      transact({ label }, (tx) => updateConcepts(tx, [ownerId], { documentId: id }));
      return { collection: 'concepts', id: ownerId };
    }
    if (questions.get(ownerId)?.answerDocumentId === null) {
      transact({ label }, (tx) => updateQuestions(tx, [ownerId], { answerDocumentId: id }));
      return { collection: 'questions', id: ownerId };
    }
    const attempt = attempts.get(ownerId);
    if (attempt?.documentId === null) {
      transact({ label }, (tx) => updateAttempt(tx, ownerId, { documentId: id }));
      return { collection: 'questions', id: attempt.questionId };
    }
  }
  const draft =
    table === 'documents'
      ? { title: 'Restored text', documentId: id }
      : { title: 'Restored drawing', documentId: createDocumentWith(id) };
  const concept = transact({ label }, (tx) => createConcept(tx, draft));
  return { collection: 'concepts', id: concept.id };
}

function createDocumentWith(drawingId: Id): Id {
  const id = createId('doc');
  const block = {
    id: crypto.randomUUID(),
    type: DRAWING_BLOCK,
    props: { drawingId },
    children: [],
  };
  saveDocument(id, [block]);
  return id;
}
