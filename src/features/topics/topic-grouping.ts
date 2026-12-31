import { useEntities } from '@/data';
import {
  updateBoard,
  updateConcepts,
  updateQuestions,
  type Id,
  type SubpageScope,
  type Topic,
  type Tx,
} from '@/domain';
import { TOPIC_WORDS } from '@/shared/config/space';
import { capitalize } from '@/shared/lib/format';
import { NO_GROUP, type GroupKey, type TableGrouping } from '@/shared/ui/data-table';

const SET: Record<SubpageScope, (tx: Tx, id: Id, topicIds: readonly Id[]) => void> = {
  concepts: (tx, id, topicIds) => updateConcepts(tx, [id], { topicIds }),
  questions: (tx, id, topicIds) => updateQuestions(tx, [id], { topicIds }),
  boards: (tx, id, topicIds) => updateBoard(tx, id, { topicIds }),
};

const NO_TOPIC: GroupKey = {
  key: NO_GROUP,
  label: `No ${TOPIC_WORDS.one}`,
  order: Number.MAX_SAFE_INTEGER,
};
const groupOf = ({ id, name, color, order }: Topic): GroupKey => ({
  key: id,
  label: name,
  tone: color,
  order,
});

/** Groups rows by topic, in the order of the settings. */
export function useTopicGrouping<T extends { topicIds: readonly Id[] }>(
  scope: SubpageScope,
): TableGrouping<T> {
  const topics = useEntities((state) => state.topics);
  return {
    id: 'topic',
    label: capitalize(TOPIC_WORDS.one),
    getGroups: ({ topicIds }) => {
      const known = topicIds.flatMap((id) => topics.get(id) ?? []);
      return known.length > 0 ? known.map(groupOf) : [NO_TOPIC];
    },
    groups: [...[...topics.values()].map(groupOf), NO_TOPIC],
    isLink: true,
    move(tx, ids, from, to) {
      for (const id of ids) {
        const before = tx.get(scope, id)?.topicIds;
        if (!before) continue;
        const kept = before.filter((topicId) => topicId !== from);
        SET[scope](tx, id, to === NO_GROUP ? kept : [...new Set([...kept, to])]);
      }
    },
  };
}
