import { CalendarClock, CircleDashed, Flag, Link2, SignalHigh, Tags } from 'lucide-react';
import { confidenceLabel, type Question } from '@/domain';
import { DateProperties, PriorityBadge, ReferenceList, StatusBadge } from '@/features/knowledge';
import { SubpageProperty } from '@/features/subpages';
import { TopicTags } from '@/features/topics';
import { plural } from '@/shared/lib/format';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { Property, ValueButton } from '@/shared/ui/Property';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { questionActions } from './question-actions';

export function QuestionProperties({ question }: { question: Question }) {
  const ids = [question.id];
  return (
    <div>
      <Property icon={Tags} label="Topics">
        <ValueButton label="Topics" onOpen={(anchor) => questionActions.chooseTopics(anchor, ids)}>
          {question.topicIds.length > 0 ? (
            <TopicTags ids={question.topicIds} />
          ) : (
            <span className="text-fg-faint">Add topics</span>
          )}
        </ValueButton>
      </Property>
      <SubpageProperty scope="questions" record={question} />
      <Property icon={CircleDashed} label="Status">
        <ValueButton
          label="Status"
          onOpen={(anchor) => questionActions.chooseStatus(anchor, ids, question.status)}
        >
          <StatusBadge status={question.status} />
        </ValueButton>
      </Property>
      <Property icon={Flag} label="Priority">
        <ValueButton
          label="Priority"
          onOpen={(anchor) => questionActions.choosePriority(anchor, ids, question.priority)}
        >
          <PriorityBadge priority={question.priority} />
        </ValueButton>
      </Property>
      <Property icon={SignalHigh} label="Confidence">
        <ValueButton
          label="Confidence"
          onOpen={(anchor) => questionActions.chooseConfidence(anchor, ids, question.confidence)}
        >
          <LevelMeter level={question.confidence} label={confidenceLabel(question.confidence)} />
          <span className="ml-1">{confidenceLabel(question.confidence)}</span>
        </ValueButton>
      </Property>
      <Property icon={CalendarClock} label="Reviewed">
        {question.lastReviewedAt ? (
          <span className="text-fg-muted">
            <RelativeTime at={question.lastReviewedAt} />,{' '}
            {question.reviewCount === 1
              ? 'once so far'
              : `${plural(question.reviewCount, 'time')} in total`}
          </span>
        ) : (
          <span className="text-fg-faint">Never</span>
        )}
      </Property>
      <Property icon={Link2} label="References">
        <ReferenceList
          references={question.references}
          onChange={(references) => questionActions.update(ids, { references }, 'Edit references')}
        />
      </Property>
      <DateProperties collection="questions" record={question} />
    </div>
  );
}
