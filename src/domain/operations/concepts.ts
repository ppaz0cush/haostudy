import type { Concept, Id, ManagedFields } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { deleteRelationships } from './relationships';

export type ConceptDraft = Pick<Concept, 'title'> & Partial<Omit<Concept, ManagedFields | 'title'>>;

export type ConceptPatch = Partial<Omit<Concept, ManagedFields>>;

export function createConcept(tx: Tx, draft: ConceptDraft): Concept {
  const now = nowIso();
  const concept: Concept = {
    description: '',
    topicIds: [],
    subpageIds: [],
    status: 'new',
    priority: 'medium',
    references: [],
    documentId: null,
    archivedAt: null,
    ...draft,
    title: draft.title.trim(),
    id: createId('cpt'),
    createdAt: now,
    updatedAt: now,
    datesSetAt: null,
  };
  tx.put('concepts', concept);
  return concept;
}

export function updateConcepts(tx: Tx, ids: readonly Id[], patch: ConceptPatch): void {
  const updatedAt = nowIso();
  for (const id of ids) tx.update('concepts', id, { ...patch, updatedAt });
}

export function setConceptsArchived(tx: Tx, ids: readonly Id[], archived: boolean): void {
  updateConcepts(tx, ids, { archivedAt: archived ? nowIso() : null });
}

/**
 * Deletes concepts everywhere: their board nodes and relationships disappear, while questions
 * and topics survive and only lose the reference.
 */
export function deleteConcepts(tx: Tx, ids: readonly Id[]): void {
  const doomed = new Set(ids);
  const survives = (id: Id) => !doomed.has(id);
  deleteRelationships(
    tx,
    tx
      .list('relationships')
      .filter(({ sourceId, targetId }) => doomed.has(sourceId) || doomed.has(targetId))
      .map(({ id }) => id),
  );
  for (const node of tx.list('boardNodes')) {
    if (doomed.has(node.conceptId)) tx.remove('boardNodes', node.id);
  }
  for (const { id, conceptIds } of tx.list('questions')) {
    if (!conceptIds.every(survives)) {
      tx.update('questions', id, { conceptIds: conceptIds.filter(survives) });
    }
  }
  for (const { id, fundamentalConceptIds } of tx.list('topics')) {
    if (!fundamentalConceptIds.every(survives)) {
      tx.update('topics', id, { fundamentalConceptIds: fundamentalConceptIds.filter(survives) });
    }
  }
  for (const id of doomed) tx.remove('concepts', id);
}
