import { Timer } from 'lucide-react';
import { useNavigate } from 'react-router';
import { selectAttemptsByQuestion, useEntities } from '@/data';
import { isUnfinished, type Attempt, type Id } from '@/domain';
import { routes } from '@/navigation';
import { formatDuration } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { attemptActions } from './attempt-actions';
import { useAttemptClocks } from './attempt-clock';

const NONE: readonly Attempt[] = [];

/** What the attempt's page has to know about where it was opened. A reload keeps it. */
export interface AttemptOrigin {
  /** After rating, the session goes on. */
  isPractice?: boolean;
}

interface BeginAttemptProps {
  questionId: Id;
  origin?: AttemptOrigin;
  /** What was written already. The attempt goes on with it. */
  sketch?: string;
  onBegin?: () => void;
}

/** The way to a page with room and a clock. It keeps quiet: most questions are answered without. */
export function BeginAttempt({ questionId, origin, sketch, onBegin }: BeginAttemptProps) {
  const navigate = useNavigate();
  const plannedMinutes = useAttemptClocks((state) => state.plannedMinutes);
  const begin = () => {
    const id = attemptActions.begin(questionId, sketch);
    if (!id) return;
    onBegin?.();
    void navigate(routes.attempt(questionId, id), { state: origin });
  };
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-xs text-fg-faint">
      <Button size="sm" variant="ghost" icon={Timer} onClick={begin}>
        Start a full attempt
      </Button>
      <span className="truncate">
        {plannedMinutes !== null && `${plannedMinutes} minutes, `}room to write and draw
      </span>
    </div>
  );
}

/** Attempts that were interrupted, or not rated yet. */
export function UnfinishedAttempts({
  questionId,
  origin,
}: Pick<BeginAttemptProps, 'questionId' | 'origin'>) {
  const navigate = useNavigate();
  const attempts = useEntities(selectAttemptsByQuestion).get(questionId) ?? NONE;
  const unfinished = attempts.filter(isUnfinished);
  if (unfinished.length === 0) return null;
  return (
    <ul aria-label="Unfinished attempts" className="my-3 grid gap-1.5">
      {unfinished
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((attempt) => (
          <li
            key={attempt.id}
            className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-md bg-hover py-1.5 pr-1.5 pl-3"
          >
            <span className="mr-auto">
              Unfinished attempt{' '}
              <span className="text-fg-faint">
                · <RelativeTime at={attempt.createdAt} /> · {formatDuration(attempt.seconds)}
              </span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => attemptActions.throwAway(attempt)}>
              Throw away
            </Button>
            <Button
              size="sm"
              onClick={() =>
                void navigate(routes.attempt(questionId, attempt.id), { state: origin })
              }
            >
              Continue
            </Button>
          </li>
        ))}
    </ul>
  );
}
