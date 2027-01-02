import { IDEA_TYPE_ID, type Concept, type Id, type ManagedFields } from '../entities';
import { createId, nowIso } from '../ids';
import { freeName, keysOf, tidyOtherNames } from '../queries/concept-names';
import { nameKey } from '../queries/text';
import { isSame } from '../same';
import type { Tx } from '../transaction';
import { deleteRelationships } from './relationships';

export type ConceptDraft = Pick<Concept, 'title'> & Partial<Omit<Concept, ManagedFields | 'title'>>;

export type ConceptPatch = Partial<Omit<Concept, ManagedFields>>;

/**
 * It is an idea unless something else is said. Two concepts never share a name, so this one gets a number behind it if there is another one. Whoever can ask for a name asks before
 * (`conceptCalled`).
 */
export function createConcept(tx: Tx, draft: ConceptDraft): Concept {
  const now = nowIso();
  const id = createId('cpt');
  tx.put('concepts', {
    otherNames: [],
    topicIds: [],
    status: 'new',
    // “low” is what he may delete later.
    priority: 'medium',
    documentId: null,
    typeId: tx.get('choices', IDEA_TYPE_ID)?.id ?? null,
    missed: '',
    lastResult: null,
    practicedAt: null,
    practiceCount: 0,
    values: {},
    ...draft,
    title: draft.title.trim(),
    id,
    createdAt: now,
    updatedAt: now,
    datesSetAt: null,
  });
  fitNames(tx, new Map([[id, undefined]]));
  return tx.get('concepts', id)!;
}

/** A new name gets a number as well if another concept has it, and another name that is taken is left out. */
export function updateConcepts(tx: Tx, ids: readonly Id[], patch: ConceptPatch): void {
  const updatedAt = nowIso();
  const isNamed = patch.title !== undefined || patch.otherNames !== undefined;
  for (const id of ids) {
    const before = tx.get('concepts', id);
    tx.update('concepts', id, { ...patch, updatedAt });
    if (isNamed) fitNames(tx, new Map([[id, before]]));
  }
}

/**
 * No two concepts share a name. These have got some just now, and where another one is called like that already they give way, because nobody can be asked: a name gets a number, and one of the
 * other names is left out. Of two of them, the one that was created first keeps it, unless they were there `together` before: then they may have shared it.
 *
 * `changed` has each of them as it was before, because the names that it had then give way to nobody.
 */
export function fitNames(
  tx: Tx,
  changed: ReadonlyMap<Id, Concept | undefined>,
  {
    together = false,
    passing = new Set(),
  }: {
    together?: boolean;
    /** They are about to go, so their names are free. */
    passing?: ReadonlySet<Id>;
  } = {},
): void {
  if (changed.size === 0) return;
  const hadBefore = (id: Id): readonly string[] => {
    const before = changed.get(id);
    return before ? keysOf(before) : [];
  };
  const taken = new Set(
    tx.list('concepts').flatMap((concept) => {
      if (passing.has(concept.id)) return [];
      const own = keysOf(concept);
      return changed.has(concept.id)
        ? own.filter((key) => hadBefore(concept.id).includes(key))
        : own;
    }),
  );
  // A name without words is none.
  taken.delete('');
  const inOrder = [...changed.keys()]
    .flatMap((id) => tx.get('concepts', id) ?? [])
    .toSorted((a, b) => (`${a.createdAt} ${a.id}` < `${b.createdAt} ${b.id}` ? -1 : 1));
  for (const concept of inOrder) {
    const { id } = concept;
    const isTaken = (name: string) =>
      taken.has(nameKey(name)) && !hadBefore(id).includes(nameKey(name));
    const title = isTaken(concept.title)
      ? freeName(tx.list('concepts'), concept.title, id)
      : concept.title;
    const tidy = tidyOtherNames(title, concept.otherNames);
    const otherNames = tidy.filter((name) => !isTaken(name));
    if (title !== concept.title || !isSame(otherNames, concept.otherNames)) {
      tx.update('concepts', id, { title, otherNames });
    }
    if (title !== concept.title) {
      tx.noteNumbered?.({ id, wanted: concept.title, title, isOther: false });
    }
    for (const wanted of tidy.filter(isTaken)) {
      tx.noteNumbered?.({ id, wanted, title, isOther: true });
    }
    if (!together) for (const key of keysOf({ title, otherNames })) if (key) taken.add(key);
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
