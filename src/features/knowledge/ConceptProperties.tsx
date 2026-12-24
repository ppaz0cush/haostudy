import { CircleDashed, Clock, Flag, Link2, Tags } from 'lucide-react';
import type { Concept } from '@/domain';
import { TopicTags } from '@/features/topics';
import { formatDateTime, formatRelative } from '@/shared/lib/format';
import { Property, ValueButton } from '@/shared/ui/Property';
import { PriorityBadge, StatusBadge } from './badges';
import { conceptActions } from './concept-actions';
import { ReferenceList } from './ReferenceList';

export function ConceptProperties({ concept }: { concept: Concept }) {
  const ids = [concept.id];
  return (
    <div>
      <Property icon={Tags} label="Topics">
        <ValueButton label="Topics" onOpen={(anchor) => conceptActions.chooseTopics(anchor, ids)}>
          {concept.topicIds.length > 0 ? (
            <TopicTags ids={concept.topicIds} />
          ) : (
            <span className="text-fg-faint">Add topics</span>
          )}
        </ValueButton>
      </Property>
      <Property icon={CircleDashed} label="Status">
        <ValueButton
          label="Status"
          onOpen={(anchor) => conceptActions.chooseStatus(anchor, ids, concept.status)}
        >
          <StatusBadge status={concept.status} />
        </ValueButton>
      </Property>
      <Property icon={Flag} label="Priority">
        <ValueButton
          label="Priority"
          onOpen={(anchor) => conceptActions.choosePriority(anchor, ids, concept.priority)}
        >
          <PriorityBadge priority={concept.priority} />
        </ValueButton>
      </Property>
      <Property icon={Link2} label="References">
        <ReferenceList concept={concept} />
      </Property>
      <Property icon={Clock} label="Modified">
        <span title={`Created ${formatDateTime(concept.createdAt)}`} className="text-fg-muted">
          {formatRelative(concept.updatedAt)}
        </span>
      </Property>
    </div>
  );
}
