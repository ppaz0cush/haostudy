import { useEntities } from '@/data';
import type { Id } from '@/domain';
import { TOPIC_WORDS } from '@/shared/config/space';
import { capitalize } from '@/shared/lib/format';
import type { TableGrouping } from '@/shared/ui/data-table';

/** Groups rows by topic, in the order of the settings. */
export function useTopicGrouping<T extends { topicIds: readonly Id[] }>(): TableGrouping<T> {
  const topics = useEntities((state) => state.topics);
  return {
    id: 'topic',
    label: capitalize(TOPIC_WORDS.one),
    getGroups: ({ topicIds }) => {
      const known = topicIds.flatMap((id) => topics.get(id) ?? []);
      return known.length > 0
        ? known.map(({ id, name, color, order }) => ({ key: id, label: name, tone: color, order }))
        : [{ key: 'none', label: `No ${TOPIC_WORDS.one}`, order: Number.MAX_SAFE_INTEGER }];
    },
  };
}
