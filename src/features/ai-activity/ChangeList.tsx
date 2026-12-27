import { readAiJob } from '@/data';
import type { AiJob, AiJobChanges } from '@/contract';
import { usePages } from '@/shared/hooks/use-pages';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Loading } from '@/shared/ui/feedback';
import { ChangeRow } from './ChangeRow';

/** So much of what has stayed is shown without being asked for. */
const STAYS_SHOWN = 5;

/** Everything that a job has done to each thing, or only what could not be undone, which the server sends first. */
export function ChangeList({ job, onlyStays }: { job: AiJob; onlyStays: boolean }) {
  const { pages, problem, isLoading, hasMore, showMore, reload } = usePages(
    job,
    async (before: readonly Omit<AiJobChanges, 'job'>[]): Promise<Omit<AiJobChanges, 'job'>> =>
      (await readAiJob(job.id, before.at(-1)?.next ?? 0)) ?? { items: [], total: 0, next: null },
  );
  const [first] = pages;
  if (!first) {
    return problem ? (
      <p className="mt-2 text-danger">
        This could not be loaded. {problem}{' '}
        <Button size="sm" onClick={reload}>
          Try again
        </Button>
      </p>
    ) : (
      <Loading className="justify-start px-0 py-2" />
    );
  }
  const all = pages.flatMap(({ items }) => items);
  const items = onlyStays ? all.filter(({ stays }) => stays).slice(0, STAYS_SHOWN) : all;
  const more = job.stayCount - items.length;
  return (
    <>
      <ul
        aria-label={onlyStays ? 'What was not undone' : 'What was done'}
        className="mt-1.5 border-l border-line pl-3"
      >
        {items.map((change) => (
          <ChangeRow key={`${change.type} ${change.id}`} change={change} />
        ))}
      </ul>
      {onlyStays && more > 0 && (
        <p className="mt-1 text-fg-muted">
          {plural(more, 'other thing')} could not be undone, too.
        </p>
      )}
      {problem && <p className="mt-2 text-danger">Not everything could be loaded. {problem}</p>}
      {!onlyStays && hasMore && (
        <Button size="sm" className="mt-2" disabled={isLoading} onClick={showMore}>
          Show more of {first.total.toLocaleString('en')}
        </Button>
      )}
    </>
  );
}
