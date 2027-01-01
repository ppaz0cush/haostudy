import { adoptText, createConcept, createId, DRAWING_BLOCK, type Id } from '@/domain';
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
 * a new concept. Returns the owner, or the question of an attempt, or the concept of a result.
 */
export async function adoptOwnerless({
  table,
  id,
}: Pick<OwnerlessContent, 'table' | 'id'>): Promise<{
  collection: 'concepts' | 'questions';
  id: Id;
}> {
  await checkNow();
  if (table === 'documents') {
    const owner = transact({ label: 'Restore text' }, (tx) => adoptText(tx, id));
    if (owner.collection === 'concepts') return { collection: 'concepts', id: owner.id };
    const { attempts, practiceResults } = useEntities.getState();
    const result = practiceResults.get(owner.id);
    if (result) return { collection: 'concepts', id: result.conceptId };
    return { collection: 'questions', id: attempts.get(owner.id)?.questionId ?? owner.id };
  }
  const documentId = createDocumentWith(id);
  const concept = transact({ label: 'Restore drawing' }, (tx) =>
    createConcept(tx, { title: 'Restored drawing', documentId }),
  );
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
