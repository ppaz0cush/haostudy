import { GraduationCap } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useEntities } from '@/data';
import {
  questionsForPractice,
  STALE_AFTER_DAYS,
  type Id,
  type PracticeFocus,
  type PracticeOrder,
} from '@/domain';
import { startPractice } from '@/features/questions';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/controls';
import { usePracticeOptions } from './practice-options';

const FOCUSES: readonly { value: PracticeFocus; label: string; hint: string }[] = [
  { value: 'weak', label: 'Needs practice', hint: 'not rated, blank, weak or partial' },
  {
    value: 'stale',
    label: 'Not seen lately',
    hint: `no review in the last ${STALE_AFTER_DAYS} days`,
  },
  { value: 'important', label: 'High priority', hint: 'whatever the confidence' },
  { value: 'all', label: 'Everything', hint: 'all questions' },
];

const ORDERS: readonly { value: PracticeOrder; label: string }[] = [
  { value: 'weakest', label: 'Weakest first' },
  { value: 'oldest', label: 'Longest ago' },
  { value: 'random', label: 'Shuffled' },
];

const LIMITS = [10, 20, 50, null] as const;

interface SessionOptionsProps {
  topicIds: readonly Id[];
  onStart?: () => void;
}

/** Chooses which questions to practice and starts the session. */
export function SessionOptions({ topicIds, onStart }: SessionOptionsProps) {
  const navigate = useNavigate();
  const questions = useEntities((state) => state.questions);
  const topics = useEntities((state) => state.topics);
  const { focus, order, limit } = usePracticeOptions();
  const available = (value: PracticeFocus) =>
    questionsForPractice(questions.values(), { topicIds, focus: value, order: 'oldest' }).length;
  const count = Math.min(available(focus), limit ?? Infinity);

  const start = () => {
    const chosen = questionsForPractice(questions.values(), { topicIds, focus, order });
    const names = topicIds.flatMap((id) => topics.get(id)?.name ?? []);
    const title =
      names.length === 0
        ? 'All topics'
        : names.length <= 2
          ? names.join(' and ')
          : `${names.length} topics`;
    startPractice(
      title,
      chosen.slice(0, limit ?? undefined).map(({ id }) => id),
    );
    onStart?.();
    void navigate(routes.practice);
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label="Which questions" className="flex flex-col gap-px">
        {FOCUSES.map(({ value, label, hint }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === focus}
            onClick={() => usePracticeOptions.setState({ focus: value })}
            className={cn(
              '-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-hover',
              value === focus && 'bg-active hover:bg-active',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'size-3.5 shrink-0 rounded-full border border-line-strong',
                value === focus && 'border-4 border-accent',
              )}
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{label}</span>
              <span className="block truncate text-xs text-fg-faint">{hint}</span>
            </span>
            <span className="text-xs text-fg-muted tabular-nums">{available(value)}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-fg-faint">Order</span>
        <Segmented
          label="Order"
          value={order}
          options={ORDERS}
          onValueChange={(next) => usePracticeOptions.setState({ order: next })}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-fg-faint">Number of questions</span>
        <Segmented
          label="Number of questions"
          value={String(limit)}
          options={LIMITS.map((value) => ({
            value: String(value),
            label: value === null ? 'All' : String(value),
          }))}
          onValueChange={(next) =>
            usePracticeOptions.setState({ limit: next === 'null' ? null : Number(next) })
          }
        />
      </div>
      <Button
        variant="primary"
        size="lg"
        icon={GraduationCap}
        disabled={count === 0}
        onClick={start}
      >
        {count === 0 ? 'No questions match' : `Practice ${plural(count, 'question')}`}
      </Button>
    </div>
  );
}
