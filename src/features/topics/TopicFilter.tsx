import { Tags } from 'lucide-react';
import { useEntities } from '@/data';
import type { Id } from '@/domain';
import { useLive, type Live } from '@/shared/lib/live';
import { FilterButton } from '@/shared/ui/FilterButton';
import { openTopicPicker } from './TopicPicker';

interface TopicFilterProps {
  value: Live<readonly Id[]>;
  onChange: (topicIds: Id[]) => void;
}

/** Shows rows that belong to any of the chosen topics. */
export function TopicFilter({ value, onChange }: TopicFilterProps) {
  const topics = useEntities((state) => state.topics);
  return (
    <FilterButton
      icon={Tags}
      label="Topic"
      summary={useLive(value)
        .map((id) => topics.get(id)?.name ?? 'Deleted topic')
        .join(', ')}
      onOpen={(anchor) => openTopicPicker(anchor, value, onChange, { canCreate: false })}
      onClear={() => onChange([])}
    />
  );
}
