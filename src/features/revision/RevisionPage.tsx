import { ArrowRight, BookOpen, GraduationCap } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { selectQuestionsByTopic, selectTopics, useEntities } from '@/data';
import { readinessOf, type Id } from '@/domain';
import { usePracticeSession } from '@/features/questions';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/Button';
import { Checkbox } from '@/shared/ui/controls';
import { EmptyState } from '@/shared/ui/feedback';
import { PageHeader } from '@/shared/ui/PageHeader';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { Dot } from '@/shared/ui/Tag';
import { ConfidenceBar } from './ConfidenceBar';
import { SessionOptions } from './SessionOptions';

const COLUMNS = 'grid grid-cols-[1.5rem_minmax(8rem,14rem)_minmax(6rem,1fr)_6rem_5rem_6rem_4.5rem]';

/** Shows where recall is weak and starts practice sessions. */
export function RevisionPage() {
  useDocumentTitle('Revision');
  const topics = useEntities(selectTopics);
  const questionsByTopic = useEntities(selectQuestionsByTopic);
  const [chosen, setChosen] = useState<ReadonlySet<Id>>(new Set());
  const rows = topics
    .map((topic) => ({ topic, readiness: readinessOf(questionsByTopic.get(topic.id) ?? []) }))
    .filter(({ readiness }) => readiness.total > 0);
  const toggle = (id: Id) =>
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Revision" />
      <div className="@container min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-300 items-start gap-8 px-6 pt-2 pb-16 @max-4xl:flex-col-reverse">
          <section aria-label="Topics" className="min-w-0 flex-1 @max-4xl:w-full">
            {rows.length === 0 ? (
              <EmptyState
                icon={GraduationCap}
                title="Nothing to revise yet"
                description="Add interview questions and file them under topics; they appear here."
                className="py-20"
              />
            ) : (
              <>
                <div
                  className={cn(
                    COLUMNS,
                    'h-8 items-center gap-x-3 border-b border-line px-2 text-xs font-medium text-fg-faint',
                  )}
                >
                  <span />
                  <span>Topic</span>
                  <span>Recall</span>
                  <span className="text-right">Needs practice</span>
                  <span className="text-right">Questions</span>
                  <span>Reviewed</span>
                  <span />
                </div>
                <ul>
                  {rows.map(({ topic, readiness }) => (
                    <li
                      key={topic.id}
                      onClick={(event) => {
                        const isControl = (event.target as Element).closest('a, [role=checkbox]');
                        if (!isControl) toggle(topic.id);
                      }}
                      className={cn(
                        COLUMNS,
                        'group h-10 items-center gap-x-3 border-b border-line px-2 hover:bg-hover',
                        chosen.has(topic.id) && 'bg-accent-soft hover:bg-accent-soft',
                      )}
                    >
                      <Checkbox
                        label={`Practice ${topic.name}`}
                        checked={chosen.has(topic.id)}
                        onCheckedChange={() => toggle(topic.id)}
                      />
                      <Link
                        to={routes.topic(topic.id)}
                        className="flex min-w-0 items-center gap-2 font-medium hover:underline"
                      >
                        <Dot tone={topic.color} />
                        <span className="truncate">{topic.name}</span>
                      </Link>
                      <ConfidenceBar byConfidence={readiness.byConfidence} />
                      <span className="text-right tabular-nums">{readiness.weak}</span>
                      <span className="text-right text-fg-muted tabular-nums">
                        {readiness.total}
                      </span>
                      <span className="text-fg-muted">
                        {readiness.lastReviewedAt ? (
                          <RelativeTime at={readiness.lastReviewedAt} />
                        ) : (
                          'Never'
                        )}
                      </span>
                      <Link
                        to={routes.topic(topic.id)}
                        className="flex items-center gap-1 justify-self-end rounded-md px-1.5 py-1 text-xs font-medium text-fg-muted opacity-0 group-hover:opacity-100 hover:bg-active hover:text-fg focus-visible:opacity-100"
                      >
                        <BookOpen size={13} aria-hidden />
                        Read
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <aside className="sticky top-2 w-76 shrink-0 @max-4xl:static @max-4xl:w-full">
            <UnfinishedSession />
            <div className="rounded-xl border border-line bg-panel p-4">
              <h2 className="font-semibold">Practice session</h2>
              <p className="mb-2 text-fg-muted">
                {chosen.size === 0
                  ? 'All topics. Choose some in the list to narrow it down.'
                  : topics
                      .filter(({ id }) => chosen.has(id))
                      .map(({ name }) => name)
                      .join(', ')}
              </p>
              <SessionOptions topicIds={[...chosen]} />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

function UnfinishedSession() {
  const navigate = useNavigate();
  const session = usePracticeSession((state) => state.session);
  if (!session || session.index >= session.questionIds.length) return null;
  return (
    <div className="mb-3 flex items-center gap-2 rounded-xl border border-accent/40 bg-accent-soft px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{session.title}</p>
        <p className="text-xs text-fg-muted">
          Question {session.index + 1} of {session.questionIds.length}
        </p>
      </div>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => usePracticeSession.setState({ session: null })}
      >
        Discard
      </Button>
      <Button
        size="sm"
        variant="primary"
        icon={ArrowRight}
        onClick={() => void navigate(routes.revisionPractice)}
      >
        Continue
      </Button>
    </div>
  );
}
