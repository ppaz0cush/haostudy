import { useNavigate } from 'react-router';
import { useEntities, useWiki } from '@/data';
import type { Id } from '@/domain';
import { ValueButton } from '@/shared/ui/Property';
import { Tag } from '@/shared/ui/Tag';
import { chooseTags, showArticlesWith } from './article-actions';
import { useIsEditing } from './wiki-view';

/** The tags of an article. Each one leads to all articles that have it. */
export function ArticleTags({ id }: { id: Id }) {
  const navigate = useNavigate();
  const topicIds = useWiki(({ articles }) => articles.get(id)?.topicIds) ?? [];
  const isEditing = useIsEditing();
  const topics = useEntities((state) => state.topics);
  const present = topicIds.flatMap((topicId) => topics.get(topicId) ?? []);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {present.map((topic) => (
        <button
          key={topic.id}
          type="button"
          title={`All articles with ${topic.name}`}
          onClick={() => showArticlesWith(topic.id, navigate)}
          className="flex min-w-0 rounded hover:brightness-110"
        >
          <Tag tone={topic.color}>{topic.name}</Tag>
        </button>
      ))}
      {isEditing && (
        <ValueButton
          label="Tags"
          onOpen={(anchor) => chooseTags(anchor, id)}
          className="whitespace-nowrap text-fg-faint"
        >
          {present.length > 0 ? '+' : 'Add tags'}
        </ValueButton>
      )}
    </span>
  );
}
