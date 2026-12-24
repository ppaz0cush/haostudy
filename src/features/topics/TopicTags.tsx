import { Link } from 'react-router';
import { useEntities } from '@/data';
import type { Id } from '@/domain';
import { routes } from '@/navigation';
import { Tag } from '@/shared/ui/Tag';

/** Colored topic labels. Ids of deleted topics are skipped. */
export function TopicTags({ ids, linked }: { ids: readonly Id[]; linked?: boolean }) {
  const topics = useEntities((state) => state.topics);
  return ids.map((id) => {
    const topic = topics.get(id);
    if (!topic) return null;
    const tag = <Tag tone={topic.color}>{topic.name}</Tag>;
    return linked ? (
      <Link
        key={id}
        to={routes.topic(id)}
        title={`Open ${topic.name}`}
        className="hover:brightness-110"
      >
        {tag}
      </Link>
    ) : (
      <span key={id} className="inline-flex min-w-0">
        {tag}
      </span>
    );
  });
}
