import { Bot } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { readAiJob, useEntities } from '@/data';
import type { Id } from '@/domain';
import { BackButton, routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { useRecheck } from '@/shared/hooks/use-recheck';
import { EmptyState, Loading, LoadProblem } from '@/shared/ui/feedback';
import { PageHeader } from '@/shared/ui/PageHeader';
import { useFinishedCount } from './job-actions';
import { JobEntry } from './JobEntry';

/** One entry with everything in it, for links to it. */
export function AiJobPage() {
  const { jobId = '' } = useParams();
  return <Job key={jobId} id={jobId} />;
}

function Job({ id }: { id: Id }) {
  useDocumentTitle('AI activity');
  const entities = useEntities();
  const finished = useFinishedCount();
  const trigger = useMemo(() => ({ entities, finished }), [entities, finished]);
  const { value, problem, reload } = useLoaded(trigger, () => readAiJob(id));
  useRecheck(reload);
  return (
    <>
      <PageHeader
        title={
          <>
            <BackButton fallback={routes.aiActivity()} />
            <h1 className="truncate text-lg font-semibold">
              <Link to={routes.aiActivity()} className="hover:underline">
                AI activity
              </Link>
            </h1>
          </>
        }
      />
      {value ? (
        <div className="min-h-0 flex-1 overflow-y-auto border-t border-line">
          <ul className="mx-auto w-full max-w-220 px-6 pt-2 pb-20">
            <JobEntry job={value.job} isAlone />
          </ul>
        </div>
      ) : value === null ? (
        <EmptyState
          icon={Bot}
          title="This entry does not exist any more"
          description="Entries disappear when all data is replaced, for example by a backup."
          className="pt-20"
        />
      ) : problem ? (
        <LoadProblem reason={problem} onRetry={reload} />
      ) : (
        <Loading />
      )}
    </>
  );
}
