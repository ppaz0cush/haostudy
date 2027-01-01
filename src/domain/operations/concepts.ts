import { IDEA_TYPE_ID, type Concept, type Id, type ManagedFields } from '../entities';
import { createId, nowIso } from '../ids';
import { freeName, keyOfConcept } from '../queries/concept-names';
import { isSameName } from '../queries/text';
import type { Tx } from '../transaction';
import { deleteRelationships } from './relationships';

export type ConceptDraft = Pick<Concept, 'title'> & Partial<Omit<Concept, ManagedFields | 'title'>>;

export type ConceptPatch = Partial<Omit<Concept, ManagedFields>>;

/**
 * It is an idea unless something else is said. Two concepts never have the same name, so this one gets a number behind it if there is another one. Whoever can ask for a name asks before
 * (`conceptCalled`).
 */
export function createConcept(tx: Tx, draft: ConceptDraft): Concept {
  const now = nowIso();
  const wanted = draft.title.trim();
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
    title: freeName(tx.list('concepts'), wanted),
    id: createId('cpt'),
    createdAt: now,
    updatedAt: now,
    datesSetAt: null,
  };
  tx.put('concepts', concept);
  const { id, title } = concept;
  if (title !== wanted) tx.noteNumbered?.({ id, wanted, title });
  return concept;
}

/** A new name gets a number as well if another concept has it. */
export function updateConcepts(tx: Tx, ids: readonly Id[], patch: ConceptPatch): void {
  const updatedAt = nowIso();
  const { title } = patch;
  const renamed =
    title === undefined
      ? []
      : ids.filter((id) => !isSameName(tx.get('concepts', id)?.title ?? '', title));
  for (const id of ids) tx.update('concepts', id, { ...patch, updatedAt });
  for (const id of renamed) numberNames(tx, [id]);
}

/**
 * Puts a number behind the names that these concepts have just got, where another one is called like that already. Of two of them, the one that was created first keeps its name, unless they
 * were there `together` before: then they may have had the same one.
 */
export function numberNames(
  tx: Tx,
  newcomers: readonly Id[],
  { together = false }: { together?: boolean } = {},
): void {
  if (newcomers.length === 0) return;
  const isNew = new Set(newcomers);
  const taken = new Set(
    tx
      .list('concepts')
      .filter(({ id }) => !isNew.has(id))
      .map(keyOfConcept),
  );
  // A name without words is none.
  taken.delete('');
  const inOrder = [...isNew]
    .flatMap((id) => tx.get('concepts', id) ?? [])
    .toSorted((a, b) => (`${a.createdAt} ${a.id}` < `${b.createdAt} ${b.id}` ? -1 : 1));
  for (const concept of inOrder) {
    const key = keyOfConcept(concept);
    if (taken.has(key)) {
      const { id, title: wanted } = concept;
      const title = freeName(tx.list('concepts'), wanted, id);
      tx.update('concepts', id, { title });
      tx.noteNumbered?.({ id, wanted, title });
    } else if (!together && key) taken.add(key);
  }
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
