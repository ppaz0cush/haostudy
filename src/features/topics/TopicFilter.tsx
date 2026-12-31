import { Tags } from 'lucide-react';
import { useEntities } from '@/data';
import type { Id, LinkMatch } from '@/domain';
import { TOPIC_WORDS } from '@/shared/config/space';
import { capitalize } from '@/shared/lib/format';
import type { Live } from '@/shared/lib/live';
import { LinkFilter } from '@/shared/ui/LinkFilter';
import { TopicPicker } from './TopicPicker';

interface TopicFilterProps {
  value: Live<readonly Id[]>;
  match: Live<LinkMatch>;
  onChange: (topicIds: Id[]) => void;
  onMatchChange: (match: LinkMatch) => void;
}

/** Shows rows that have any or none of the chosen topics, no topic at all, or some topic. */
export function TopicFilter(props: TopicFilterProps) {
  const topics = useEntities((state) => state.topics);
  return (
    <LinkFilter
      {...props}
      icon={Tags}
      label={capitalize(TOPIC_WORDS.one)}
      nameOf={(id) => topics.get(id)?.name ?? `Deleted ${TOPIC_WORDS.one}`}
      picker={<TopicPicker value={props.value} onChange={props.onChange} canCreate={false} />}
    />
  );
}
