import { CalendarClock, Flag, Gauge, SignalHigh, Tags } from 'lucide-react';
import { confidenceLabel, type Question } from '@/domain';
import { DateProperties, PriorityBadge } from '@/features/knowledge';
import { TopicTags } from '@/features/topics';
import { formatDateTime, formatRelative, plural } from '@/shared/lib/format';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { Property, ValueButton } from '@/shared/ui/Property';
import { questionActions } from './question-actions';
import { DifficultyBadge } from './question-table';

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
      <Property icon={Flag} label="Priority">
        <ValueButton
          label="Priority"
          onOpen={(anchor) => questionActions.choosePriority(anchor, ids, question.priority)}
        >
          <PriorityBadge priority={question.priority} />
        </ValueButton>
      </Property>
      <Property icon={Gauge} label="Difficulty">
        <ValueButton
          label="Difficulty"
          onOpen={(anchor) => questionActions.chooseDifficulty(anchor, ids, question.difficulty)}
        >
          <DifficultyBadge difficulty={question.difficulty} />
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
          <span title={formatDateTime(question.lastReviewedAt)} className="text-fg-muted">
            {formatRelative(question.lastReviewedAt)}, {plural(question.reviewCount, 'time')} in
            total
          </span>
        ) : (
          <span className="text-fg-faint">Never</span>
        )}
      </Property>
      <DateProperties collection="questions" record={question} />
    </div>
  );
}
