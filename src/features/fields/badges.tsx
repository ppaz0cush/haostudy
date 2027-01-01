import { ChevronDown, ChevronUp, Equal } from 'lucide-react';
import { useEntities } from '@/data';
import { onOneLine, type Id, type Priority, type Rating, type Status } from '@/domain';
import { choiceOf } from '@/shared/ui/choices';
import { Tag } from '@/shared/ui/Tag';
import { RESULT_CHOICES, STATUS_CHOICES } from './labels';

export function StatusBadge({ status }: { status: Status }) {
  const { label, tone } = choiceOf(STATUS_CHOICES, status);
  return <Tag tone={tone ?? 'gray'}>{label}</Tag>;
}

const PRIORITY_ICONS = { high: ChevronUp, medium: Equal, low: ChevronDown } as const;
const PRIORITY_TONES = { high: 'red', medium: 'amber', low: 'gray' } as const;

export function PriorityBadge({ priority }: { priority: Priority }) {
  const Icon = PRIORITY_ICONS[priority];
  return (
    <span
      data-tone={PRIORITY_TONES[priority]}
      className="inline-flex items-center gap-1 capitalize"
    >
      <Icon size={14} strokeWidth={2.5} aria-hidden className="text-tone-solid" />
      {priority}
    </span>
  );
}

export function ResultBadge({ result }: { result: Rating }) {
  const { label, tone } = choiceOf(RESULT_CHOICES, result);
  return <Tag tone={tone ?? 'gray'}>{label}</Tag>;
}

/** Types, and the choices of a field that the user has made. Those that were deleted are skipped. */
export function ChoiceTags({ ids }: { ids: readonly Id[] }) {
  const choices = useEntities((state) => state.choices);
  return ids.map((id) => {
    const choice = choices.get(id);
    return (
      choice && (
        <span key={id} title={choice.name} className="inline-flex min-w-0">
          <Tag tone={choice.color}>{onOneLine(choice.name)}</Tag>
        </span>
      )
    );
  });
}

/** Colored topic labels. Those that were deleted are skipped. */
export function TopicTags({ ids }: { ids: readonly Id[] }) {
  const topics = useEntities((state) => state.topics);
  return ids.map((id) => {
    const topic = topics.get(id);
    return (
      topic && (
        <span key={id} title={topic.name} className="inline-flex min-w-0">
          <Tag tone={topic.color}>{onOneLine(topic.name)}</Tag>
        </span>
      )
    );
  });
}
