import { transact, undoHandle } from '@/data';
import { nearestTopics, updateConcepts, type ConceptPatch, type Id, type Tx } from '@/domain';
import { plural } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';

/** One step for undo, and a message when it was more than the one concept in front of him. */
export function changeConcepts(
  ids: readonly Id[],
  label: string,
  change: ConceptPatch | ((tx: Tx) => void),
  /** Changes with the same one right after each other are one step. */
  mergeKey?: string,
): void {
  transact({ label, mergeKey }, (tx) => {
    if (typeof change === 'function') change(tx);
    else updateConcepts(tx, ids, change);
  });
  if (ids.length < 2) return;
  toast({
    id: 'concepts-changed',
    title: `${label} for ${plural(ids.length, 'concept')}`,
    action: { label: 'Undo', onClick: undoHandle() },
  });
}

interface ListChange {
  added: readonly Id[];
  removed: readonly Id[];
}

/** What was chosen and given up. Several concepts can have different ones, and what they do not share stays as it is. */
export const changeBetween = (before: readonly Id[], after: readonly Id[]): ListChange => ({
  added: after.filter((id) => !before.includes(id)),
  removed: before.filter((id) => !after.includes(id)),
});

export const applyChange = (list: readonly Id[], { added, removed }: ListChange): Id[] => [
  ...new Set([...list.filter((id) => !removed.includes(id)), ...added]),
];

/** What all of these lists have. */
export const shared = (lists: readonly (readonly Id[])[]): Id[] =>
  (lists[0] ?? []).filter((id) => lists.every((list) => list.includes(id)));

/** A concept only gets the nearest topics, because they say what is above them. So whoever chooses one below another has changed the other one. */
export const changeTopics = (ids: readonly Id[], change: ListChange): void =>
  changeConcepts(ids, 'Set topics', (tx) => {
    const topics = { get: (id: Id) => tx.get('topics', id) };
    for (const id of ids) {
      const concept = tx.get('concepts', id);
      if (!concept) continue;
      const topicIds = nearestTopics(topics, applyChange(concept.topicIds, change));
      updateConcepts(tx, [id], { topicIds });
    }
  });
