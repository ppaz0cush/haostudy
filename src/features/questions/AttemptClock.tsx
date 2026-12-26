import { Timer } from 'lucide-react';
import type { Attempt } from '@/domain';
import { formatClock } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Tooltip } from '@/shared/ui/Tooltip';
import { attemptActions } from './attempt-actions';
import { useRunningClock } from './attempt-clock';

/** Runs as long as it is shown. Only this is drawn again every second, not the text next to it. */
export function AttemptClock({ attempt }: { attempt: Attempt }) {
  const seconds = useRunningClock(attempt.id);
  const { plannedMinutes } = attempt;
  const isOver = plannedMinutes !== null && seconds >= plannedMinutes * 60;
  return (
    <>
      <Tooltip label="Change the time">
        <Button
          variant="ghost"
          icon={Timer}
          data-tone="amber"
          className={isOver ? 'text-tone-fg' : undefined}
          onClick={(event) => attemptActions.chooseTime(event.currentTarget, attempt)}
        >
          {isOver && <span>Time is up</span>}
          <span role="timer" aria-label="Time taken" className="tabular-nums">
            {formatClock(seconds)}
          </span>
          {plannedMinutes !== null && (
            <span className="font-normal text-fg-faint tabular-nums">
              / {formatClock(plannedMinutes * 60)}
            </span>
          )}
        </Button>
      </Tooltip>
      {/* There from the beginning, because only a change is read out. */}
      <span role="status" className="sr-only">
        {isOver && `${plannedMinutes} minutes are over. You can go on.`}
      </span>
    </>
  );
}
