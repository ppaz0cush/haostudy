import { adoptText, createConcept, createId, DRAWING_BLOCK, type Id } from '@/domain';
import type { OwnerlessContent, OwnerlessList } from '@/contract';
import { saveDocument } from './documents';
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
 * Gives a text or drawing an owner again: the concept that it was written for if that has no other page by now, and otherwise
 * a new one. Returns the concept.
 */
export async function adoptOwnerless({
  table,
  id,
}: Pick<OwnerlessContent, 'table' | 'id'>): Promise<Id> {
  await checkNow();
  if (table === 'documents') {
    return transact({ label: 'Restore text' }, (tx) => adoptText(tx, id)).id;
  }
  const documentId = createDocumentWith(id);
  return transact({ label: 'Restore drawing' }, (tx) =>
    createConcept(tx, { title: 'Restored drawing', documentId }),
  ).id;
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
