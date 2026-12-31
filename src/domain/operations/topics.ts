import type { Id, Topic } from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

export type TopicPatch = Partial<Omit<Topic, 'id' | 'createdAt' | 'updatedAt'>>;

export function createTopic(tx: Tx, draft: Pick<Topic, 'name'> & TopicPatch): Topic {
  const now = nowIso();
  const topic: Topic = {
    description: '',
    color: 'gray',
    fundamentalConceptIds: [],
    order: lastPlace(tx.list('topics')),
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
  for (const collection of ['concepts', 'questions', 'boards', 'templates'] as const) {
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
