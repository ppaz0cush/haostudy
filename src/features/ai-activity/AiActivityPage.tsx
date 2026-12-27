import { Bot } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { AiJobPage } from '@/contract';
import { readAiJobs, useEntities, type JobFilter } from '@/data';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { usePages } from '@/shared/hooks/use-pages';
import { useRecheck } from '@/shared/hooks/use-recheck';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { EmptyState, Loading, LoadProblem } from '@/shared/ui/feedback';
import { PageHeader } from '@/shared/ui/PageHeader';
import { useFinishedCount } from './job-actions';
import { JobEntry } from './JobEntry';
import { writerOf } from './outcome';

/** What AIs and programs have done, latest first, with a way back. */
export function AiActivityPage() {
  const [params] = useSearchParams();
  const actor = params.get('actor') ?? undefined;
  const record = params.get('record') ?? undefined;
  return <Activity key={`${actor} ${record}`} filter={{ actor, record }} />;
}

function Activity({ filter }: { filter: JobFilter }) {
  useDocumentTitle('AI activity');
  // What an AI does, here or on another computer, arrives as a change of the entities. Undoing a text or a setting does not.
  const entities = useEntities();
  const finished = useFinishedCount();
  const trigger = useMemo(() => ({ entities, finished }), [entities, finished]);
  const { pages, problem, isLoading, hasMore, showMore, reload } = usePages(
    trigger,
    (before: readonly AiJobPage[]) => readAiJobs(filter, before.at(-1)?.next ?? 0),
  );
  useRecheck(reload);
  const [first] = pages;

  if (!first) {
    return (
      <>
        <PageHeader title="AI activity" />
        {problem ? <LoadProblem reason={problem} onRetry={reload} /> : <Loading />}
      </>
    );
  }
  const isAll = !filter.actor && !filter.record;
  // One that has gone on meanwhile moves up, and can be on two pages for a moment.
  const jobs = new Map(pages.flatMap(({ items }) => items).map((job) => [job.id, job]));
  return (
    <>
      <PageHeader
        title="AI activity"
        meta={first.total > 0 && plural(first.total, 'entry', 'entries')}
      />
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-line">
        <div className="mx-auto w-full max-w-220 px-6 pt-5 pb-20">
          {!isAll ? (
            <FilterNote filter={filter} />
          ) : (
            jobs.size > 0 && (
              <p className="text-fg-muted">
                What AIs and programs have changed for you. “Undo all” takes back everything of one
                entry, text by text and paragraph by paragraph. What you have changed since stays as
                it is.
              </p>
            )
          )}
          {problem && (
            <p role="alert" className="mt-4 text-danger">
              This may not be the latest state. {problem}
            </p>
          )}
          {jobs.size === 0 ? (
            <EmptyState
              icon={Bot}
              title={isAll ? 'No AI has changed anything yet' : 'Nothing here'}
              description={
                isAll
                  ? 'When one writes something for you, it is listed here, and you can take it back.'
                  : 'No AI has changed anything of it, or all data was replaced since.'
              }
              className="pt-20"
            />
          ) : (
            <ul aria-label="AI activity" className="mt-2">
              {[...jobs.values()].map((job) => (
                <JobEntry key={job.id} job={job} />
              ))}
            </ul>
          )}
          {hasMore && (
            <Button className="mt-4" disabled={isLoading} onClick={showMore}>
              Show more
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** Says that this is not everything, for those who came from a concept or from the settings. */
function FilterNote({ filter: { actor, record } }: { filter: JobFilter }) {
  const title = useEntities(
    (state) =>
      record &&
      (state.concepts.get(record)?.title ??
        state.questions.get(record)?.title ??
        state.boards.get(record)?.name),
  );
  return (
    <p className="wrap-anywhere text-fg-muted">
      {actor && (
        <>
          Only what <bdi className="font-medium text-fg">{writerOf(actor).name}</bdi> has done.
        </>
      )}
      {record && (
        <>
          Only what has changed{' '}
          {title ? <span className="font-medium text-fg">“{title}”</span> : 'one thing'}.
        </>
      )}{' '}
      <Link to={routes.aiActivity()} className="text-accent hover:underline">
        Show everything
      </Link>
    </p>
  );
}
