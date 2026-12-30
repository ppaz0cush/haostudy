import { useNavigate } from 'react-router';
import { useEntities, useWiki } from '@/data';
import { NO_ARTICLE_FILTER, type Id } from '@/domain';
import { routes } from '@/navigation';
import { ValueButton } from '@/shared/ui/Property';
import { Tag } from '@/shared/ui/Tag';
import { chooseTags } from './article-actions';
import { useArticleList } from './wiki-view';

/** The tags of an article. Each one leads to all articles that have it. */
export function ArticleTags({ id }: { id: Id }) {
  const navigate = useNavigate();
  const topicIds = useWiki(({ articles }) => articles.get(id)?.topicIds) ?? [];
  const topics = useEntities((state) => state.topics);
  const present = topicIds.flatMap((topicId) => topics.get(topicId) ?? []);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {present.map((topic) => (
        <button
          key={topic.id}
          type="button"
          title={`All articles with ${topic.name}`}
          onClick={() => {
            useArticleList.setState({ filter: { ...NO_ARTICLE_FILTER, topicIds: [topic.id] } });
            void navigate(routes.articles);
          }}
          className="flex min-w-0 rounded hover:brightness-110"
        >
          <Tag tone={topic.color}>{topic.name}</Tag>
        </button>
      ))}
      <ValueButton
        label="Tags"
        onOpen={(anchor) => chooseTags(anchor, id)}
        className="text-fg-faint"
      >
        {present.length > 0 ? '+' : 'Add tags'}
      </ValueButton>
    </span>
  );
}
