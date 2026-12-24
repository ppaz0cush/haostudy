import type { Id, Topic } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';

export type TopicPatch = Partial<Omit<Topic, 'id' | 'createdAt' | 'updatedAt'>>;

export function createTopic(tx: Tx, draft: Pick<Topic, 'name'> & TopicPatch): Topic {
  const now = nowIso();
  const topic: Topic = {
    description: '',
    color: 'gray',
    fundamentalConceptIds: [],
    order: tx.list('topics').length,
    ...draft,
    name: draft.name.trim(),
    id: createId('top'),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('topics', topic);
  return topic;
}

export function updateTopic(tx: Tx, id: Id, patch: TopicPatch): void {
  tx.update('topics', id, { ...patch, updatedAt: nowIso() });
}

/** Deletes the grouping only; everything that was filed under it is kept. */
export function deleteTopic(tx: Tx, id: Id): void {
  for (const collection of ['concepts', 'questions', 'boards'] as const) {
    for (const entity of tx.list(collection)) {
      if (entity.topicIds.includes(id)) {
        tx.update(collection, entity.id, {
          topicIds: entity.topicIds.filter((topicId) => topicId !== id),
        });
      }
    }
  }
  tx.remove('topics', id);
}

export function setFundamental(tx: Tx, topicId: Id, conceptId: Id, included: boolean): void {
  const topic = tx.get('topics', topicId);
  if (!topic || topic.fundamentalConceptIds.includes(conceptId) === included) return;
  if (included && !tx.get('concepts', conceptId)) return;
  updateTopic(tx, topicId, {
    fundamentalConceptIds: included
      ? [...topic.fundamentalConceptIds, conceptId]
      : topic.fundamentalConceptIds.filter((id) => id !== conceptId),
  });
}

export function moveFundamental(tx: Tx, topicId: Id, conceptId: Id, toIndex: number): void {
  const topic = tx.get('topics', topicId);
  if (!topic?.fundamentalConceptIds.includes(conceptId)) return;
  const next = topic.fundamentalConceptIds.filter((id) => id !== conceptId);
  next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, conceptId);
  updateTopic(tx, topicId, { fundamentalConceptIds: next });
}
