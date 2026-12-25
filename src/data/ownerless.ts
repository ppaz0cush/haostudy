import {
  createConcept,
  createId,
  DRAWING_BLOCK,
  updateConcepts,
  updateQuestions,
  type Id,
} from '@/domain';
import type { OwnerlessContent, OwnerlessList } from '@/contract';
import { saveDocument } from './documents';
import { useEntities } from './entity-store';
import { getGateway } from './persistence';
import { checkNow } from './sync';
import { transact } from './transactions';

/**
 * Texts and drawings that belong to nothing. This only happens when something went wrong, for example on another
 * computer that saved very late.
 */
export const readOwnerless = (): Promise<OwnerlessList> => getGateway().history.readOwnerless();

/**
 * Gives a text or drawing an owner again: the one it was written for if that has no other text by now, and otherwise
 * a new concept. Returns the owner.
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
    const { concepts, questions } = useEntities.getState();
    const ownerId = id.replace(/^doc_/, '');
    if (concepts.get(ownerId)?.documentId === null) {
      transact({ label }, (tx) => updateConcepts(tx, [ownerId], { documentId: id }));
      return { collection: 'concepts', id: ownerId };
    }
    if (questions.get(ownerId)?.answerDocumentId === null) {
      transact({ label }, (tx) => updateQuestions(tx, [ownerId], { answerDocumentId: id }));
      return { collection: 'questions', id: ownerId };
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
