import type { Id, Topic } from '../entities';
import { createId, nowIso } from '../ids';
import { canBeIn, itemsAbove } from '../queries/tree';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

/** Where a topic is, `moveTopic` changes. */
export type TopicPatch = Partial<Omit<Topic, 'id' | 'createdAt' | 'updatedAt' | 'parentId'>>;

export function createTopic(
  tx: Tx,
  draft: Pick<Topic, 'name'> & TopicPatch & Partial<Pick<Topic, 'parentId'>>,
): Topic {
  const now = nowIso();
  const topic: Topic = {
    description: '',
    color: 'gray',
    parentId: null,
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

/** Puts it behind the others in its new place, with everything below it. False when that is in itself, or does not exist. */
export function moveTopic(tx: Tx, id: Id, parentId: Id | null): boolean {
  const topic = tx.get('topics', id);
  if (!topic || !canBeIn(topicsIn(tx), id, parentId)) return false;
  if (topic.parentId === parentId) return true;
  const order = lastPlace(tx.list('topics'));
  tx.update('topics', id, { parentId, order, updatedAt: nowIso() });
  return true;
}

const topicsIn = (tx: Tx) => ({ get: (id: Id) => tx.get('topics', id) });

/**
 * Deletes the grouping only; everything that was filed under it is kept. Its concepts get the topic above it, unless they have something below that one anyway, and the topics below it
 * move there. Without a topic above it, they only lose it.
 */
export function deleteTopic(tx: Tx, id: Id): void {
  const above = itemsAbove(topicsIn(tx), id)[0]?.id ?? null;
  const isBelowAbove = (topicId: Id) =>
    topicId === above || itemsAbove(topicsIn(tx), topicId).some((topic) => topic.id === above);
  for (const concept of tx.list('concepts')) {
    const { topicIds } = concept;
    if (!topicIds.includes(id)) continue;
    const isNamed = topicIds.some((topicId) => topicId !== id && isBelowAbove(topicId));
    const instead = above && !isNamed ? [above] : [];
    tx.update('concepts', concept.id, {
      topicIds: topicIds.flatMap((topicId) => (topicId === id ? instead : [topicId])),
    });
  }
  for (const collection of ['questions', 'boards', 'templates'] as const) {
    for (const entity of tx.list(collection)) {
      if (entity.topicIds.includes(id)) {
        tx.update(collection, entity.id, {
          topicIds: entity.topicIds.filter((topicId) => topicId !== id),
        });
      }
    }
  }
  for (const topic of tx.list('topics')) {
    if (topic.parentId !== id) continue;
    tx.update('topics', topic.id, { parentId: topic.id === above ? null : above });
  }
  tx.remove('topics', id);
}
