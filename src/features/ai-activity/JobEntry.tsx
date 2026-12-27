import { Bot, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { AiJob } from '@/contract';
import type { UndoDirection } from '@/data';
import { routes } from '@/navigation';
import { cn } from '@/shared/lib/cn';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { ChangeList } from './ChangeList';
import { takeBack, useRunningJob } from './job-actions';
import { KINDS, sayCounts, totalOf } from './kinds';
import { nameOfJob, writerOf } from './outcome';
import { ThingLink } from './ThingLink';

interface JobEntryProps {
  job: AiJob;
  /** On its own page, where nothing else is. */
  isAlone?: boolean;
}

/** What one AI has done for one request of the user, and the way back. */
export function JobEntry({ job, isAlone = false }: JobEntryProps) {
  const { actor, title, changedAt, state } = job;
  const [isOpen, setOpen] = useState(isAlone);
  const { name, isAi } = writerOf(actor);
  const Icon = isAi ? Bot : KeyRound;
  const isUndone = state === 'undone';
  const hasStayed = state === 'partly_undone' && job.stayCount > 0;
  return (
    <li
      aria-label={title || `What ${name} did`}
      className="flex gap-3 border-b border-line py-3 last:border-0"
    >
      <Icon size={15} aria-hidden className="mt-0.75 shrink-0 text-fg-faint" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
          <div className="min-w-0 grow basis-72">
            <p
              className={cn(
                'font-medium wrap-anywhere whitespace-pre-line',
                !isOpen && 'line-clamp-3',
                (isUndone || !title) && 'text-fg-muted',
              )}
            >
              {title || 'Without a description'}
            </p>
            <p className="text-fg-muted">
              <Link to={routes.aiActivity({ actor })} className="wrap-anywhere hover:underline">
                <bdi>{name}</bdi>
                {!isAi && ' (key)'}
              </Link>{' '}
              · <RelativeTime at={changedAt} />
            </p>
          </div>
          <JobButtons job={job} />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3">
          <p>{sayEverything(job)}</p>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={isOpen}
            aria-label={`${isOpen ? 'Hide' : 'Show'} details of ${nameOfJob(job)}`}
            onClick={() => setOpen(!isOpen)}
            className="-ml-2 h-5"
          >
            {isOpen ? 'Hide details' : 'Show details'}
          </Button>
        </div>
        {!isOpen && <Things job={job} />}
        <JobState job={job} />
        {(isOpen || hasStayed) && <ChangeList job={job} onlyStays={!isOpen} />}
      </div>
    </li>
  );
}

/** How much it was. "Added", because it may also have been brought back from the trash. */
const sayEverything = ({ created, changed, deleted }: AiJob): string =>
  Object.entries({ Added: created, Changed: changed, Deleted: deleted })
    .filter(([, counts]) => totalOf(counts) > 0)
    .map(([verb, counts]) => `${verb} ${sayCounts(counts)}.`)
    .join(' ');

/** The most important ones by name. */
function Things({ job: { created, changed, deleted, things } }: { job: AiJob }) {
  if (things.length === 0) return null;
  const more = totalOf(created) + totalOf(changed) + totalOf(deleted) - things.length;
  return (
    <ul aria-label="Most important" className="mt-0.5 flex flex-wrap gap-x-4 text-fg-muted">
      {things.map((thing) => {
        const { icon: Icon } = KINDS[thing.type];
        return (
          <li key={`${thing.type} ${thing.id}`} className="flex max-w-full items-center gap-1.5">
            <Icon size={13} aria-hidden className="shrink-0 text-fg-faint" />
            <ThingLink thing={thing} className="max-w-80 truncate" />
          </li>
        );
      })}
      {more > 0 && <li>and {more.toLocaleString('en')} more</li>}
    </ul>
  );
}

/** Whether it is still as the AI has left it. Nothing when it is. */
function JobState({ job }: { job: AiJob }) {
  const running = useRunningJob(job.id);
  const { state, stayCount, broughtBackAt, canUndo, canBringBack } = job;
  if (running) {
    return (
      <p role="status" className="mt-1 animate-appear font-medium">
        {running.direction === 'undo' ? 'Undoing' : 'Bringing back'}…
        {running.left !== null && ` ${plural(running.left, 'step')} to go`}
      </p>
    );
  }
  if (state === 'done') {
    return (
      <>
        {broughtBackAt && (
          <p className="mt-1 text-fg-muted">
            Brought back
            <LastStep job={job} />.
          </p>
        )}
        {!canUndo && <p className="mt-1 text-fg-faint">It is too long ago to be undone.</p>}
      </>
    );
  }
  // All of it was changed since.
  if (state === 'partly_undone' && !canBringBack) {
    return <p className="mt-1 font-medium">Nothing was undone.</p>;
  }
  const isInterrupted = state === 'partly_undone' && stayCount === 0;
  return (
    <p className={cn('mt-1', state === 'undone' ? 'text-fg-muted' : 'font-medium')}>
      {state === 'undone' ? 'Undone' : isInterrupted ? 'Only a part is undone' : 'Partly undone'}
      <LastStep job={job} />
      {isInterrupted && ', because it was interrupted'}.
    </p>
  );
}

/** Who has undone it or brought it back last, and when. Only somebody else is named, because an AI can do that as well. */
function LastStep({ job }: { job: AiJob }) {
  const { undoneAt, undoneBy, broughtBackAt, broughtBackBy } = job;
  const [at, by] = broughtBackAt ? [broughtBackAt, broughtBackBy] : [undoneAt, undoneBy];
  const other = by === null || writerOf(by).isUser ? null : writerOf(by);
  return (
    <>
      {other && (
        <>
          {' by '}
          <bdi className="wrap-anywhere">{other.name}</bdi>
          {!other.isAi && ' (key)'}
        </>
      )}
      {at && (
        <>
          {' '}
          <RelativeTime at={at} />
        </>
      )}
    </>
  );
}

function JobButtons({ job }: { job: AiJob }) {
  const isRunning = useRunningJob(job.id) !== undefined;
  const actions: { label: string; direction: UndoDirection }[] = [];
  if (job.canUndo) {
    const label = job.state === 'partly_undone' && job.canBringBack ? 'Undo the rest' : 'Undo all';
    actions.push({ label, direction: 'undo' });
  }
  if (job.canBringBack) actions.push({ label: 'Bring back', direction: 'bring-back' });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {actions.map(({ label, direction }, index) => (
        <Button
          // The same button before and after, and never disabled, or the keyboard would lose its place.
          key={index}
          aria-disabled={isRunning}
          aria-label={`${label}: ${nameOfJob(job)}`}
          onClick={(event) => {
            // The second click of a double click would take back what the first one has done.
            if (event.detail < 2) void takeBack(job, direction);
          }}
          className={cn('min-w-22', isRunning && 'opacity-45')}
        >
          {label}
        </Button>
      ))}
    </div>
  );
}
