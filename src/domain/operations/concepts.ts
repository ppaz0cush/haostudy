import { IDEA_TYPE_ID, type Concept, type Id, type ManagedFields } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { deleteRelationships } from './relationships';

export type ConceptDraft = Pick<Concept, 'title'> & Partial<Omit<Concept, ManagedFields | 'title'>>;

export type ConceptPatch = Partial<Omit<Concept, ManagedFields>>;

/** It is an idea unless something else is said. */
export function createConcept(tx: Tx, draft: ConceptDraft): Concept {
  const now = nowIso();
  const concept: Concept = {
    topicIds: [],
    status: 'new',
    priority: 'low',
    documentId: null,
    typeId: tx.get('choices', IDEA_TYPE_ID)?.id ?? null,
    missed: '',
    lastResult: null,
    practicedAt: null,
    practiceCount: 0,
    values: {},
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

/** Deletes concepts with their lines and results. */
export function deleteConcepts(tx: Tx, ids: readonly Id[]): void {
  const doomed = new Set(ids);
  deleteRelationships(
    tx,
    tx
      .list('relationships')
      .filter(({ sourceId, targetId }) => doomed.has(sourceId) || doomed.has(targetId))
      .map(({ id }) => id),
  );
  for (const result of tx.list('practiceResults')) {
    if (doomed.has(result.conceptId)) tx.remove('practiceResults', result.id);
  }
  for (const id of doomed) tx.remove('concepts', id);
}
