import { Columns2, Ellipsis, History, PencilLine, Trash2, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useEntities, useQuestion } from '@/data';
import type { Attempt, Question } from '@/domain';
import { EditableDocument } from '@/features/documents';
import { openHistory, TrashLink } from '@/features/history';
import { BackButton, routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { formatShortcut, keyOf, SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { openMenu } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import { attemptActions } from './attempt-actions';
import { AttemptClock } from './AttemptClock';
import { AttemptCompare } from './AttemptCompare';
import type { AttemptOrigin } from './AttemptOffer';
import { AttemptQuestion } from './AttemptQuestion';
import { finishQuestion, usePracticeSession } from './practice-session';
import { MissingQuestion } from './QuestionPanel';

/** Room to answer a question as in an interview, and afterwards the attempt next to the answer. */
export function AttemptPage() {
  const { questionId = '', attemptId = '' } = useParams();
  const question = useQuestion(questionId);
  const attempt = useEntities((state) => state.attempts.get(attemptId));
  useDocumentTitle(question && `Attempt: ${question.title}`);

  if (!question) return <MissingQuestion />;
  if (attempt?.questionId !== questionId) {
    return (
      <EmptyState
        title="This attempt no longer exists"
        description="It was thrown away, or the link belongs to different data."
        action={<TrashLink />}
      />
    );
  }
  return <OpenAttempt key={attempt.id} question={question} attempt={attempt} />;
}

interface OpenAttemptProps {
  question: Question;
  attempt: Attempt;
}

function OpenAttempt({ question, attempt }: OpenAttemptProps) {
  const navigate = useNavigate();
  const { view, show } = useView();
  // What has been rated is a record of that day.
  const isComparing = attempt.reviewId !== null || view === 'compare';
  // Whoever opens an attempt from last month reads it. A key must not change how it was rated then.
  const [isJustWritten] = useState(attempt.reviewId === null);
  const origin = usePlaceInPractice(question);
  const wayBack = origin ? routes.revisionPractice : routes.question(question.id);

  const compare = () => show('compare');
  useShortcut(SHORTCUTS.revealWhileWriting.keys, compare, {
    enabled: !isComparing,
    inInputs: true,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={<BackButton fallback={wayBack} />}
        meta="Attempt"
        actions={
          <>
            {!isComparing && (
              <>
                <AttemptClock attempt={attempt} />
                <Button variant="primary" icon={Columns2} onClick={compare}>
                  Compare
                  <kbd className="text-xs font-normal opacity-70">
                    {formatShortcut(SHORTCUTS.revealWhileWriting.keys)}
                  </kbd>
                </Button>
              </>
            )}
            {isComparing && attempt.reviewId === null && (
              <Button variant="ghost" icon={PencilLine} onClick={() => show('write')}>
                Back to writing
              </Button>
            )}
            {isJustWritten && attempt.reviewId !== null && (
              // Not in a message as elsewhere: it would cover the note, which is what comes next.
              <Button variant="ghost" icon={Undo2} onClick={() => attemptActions.takeBack(attempt)}>
                Undo rating
              </Button>
            )}
            <IconButton
              icon={Ellipsis}
              label="Attempt actions"
              onClick={(event) =>
                openMenu(event.currentTarget, [
                  {
                    label: 'Version history…',
                    icon: History,
                    onSelect: () => openHistory({ collection: 'attempts', id: attempt.id }),
                  },
                  { type: 'separator' },
                  {
                    label: 'Throw away',
                    icon: Trash2,
                    danger: true,
                    onSelect: () => {
                      attemptActions.throwAway(attempt);
                      void navigate(wayBack, { replace: true });
                    },
                  },
                ])
              }
            />
          </>
        }
      />
      {isComparing ? (
        <AttemptCompare
          question={question}
          attempt={attempt}
          canRate={isJustWritten}
          onRate={(confidence) => {
            const reviewId = attemptActions.rate(attempt, confidence);
            if (!reviewId || !origin) return;
            finishQuestion({ reviewId });
            void navigate(routes.revisionPractice, { replace: true });
          }}
        />
      ) : (
        <AttemptText question={question} attempt={attempt} onCompare={compare} />
      )}
    </div>
  );
}

function AttemptText({
  question,
  attempt,
  onCompare,
}: OpenAttemptProps & { onCompare: () => void }) {
  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line px-14 @max-4xl:px-6">
        <div className="mx-auto w-full max-w-(--doc-width)">
          <AttemptQuestion question={question} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-14 @max-4xl:px-6">
        <article
          aria-label="Your attempt"
          className="mx-auto w-full max-w-(--doc-width) min-w-0 pt-4 pb-24"
          // The editor takes every Enter for itself, whatever is pressed with it.
          onKeyDownCapture={(event) => {
            if (keyOf(event.nativeEvent) !== SHORTCUTS.revealWhileWriting.keys) return;
            event.preventDefault();
            event.stopPropagation();
            onCompare();
          }}
        >
          <EditableDocument
            ownerId={attempt.id}
            documentId={attempt.documentId}
            onCreate={(documentId) => attemptActions.writeText(attempt.id, documentId)}
            onOpenHistory={() => openHistory({ collection: 'attempts', id: attempt.id })}
            placeholder="Answer from memory. Press “/” for headings, lists and drawings"
            autoFocus="end"
            offersTemplates
            isLast
          />
        </article>
      </div>
    </div>
  );
}

type View = 'write' | 'compare';

/** A part of the address, so that a reload shows the same. */
function useView() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state } = useLocation() as { state: unknown };
  return {
    view: params.get('view'),
    show: (view: View) => {
      const query = new URLSearchParams(window.location.search);
      if (view === 'compare') query.set('view', view);
      else query.delete('view');
      void navigate({ search: query.toString() }, { replace: true, state });
    },
  };
}

/** Whether the attempt belongs to the question that the running practice session is waiting for. */
function usePlaceInPractice({ id }: Question): boolean {
  const { state } = useLocation() as { state: AttemptOrigin | null };
  const isCurrent = usePracticeSession(({ session }) => session?.questionIds[session.index] === id);
  return isCurrent && state?.isPractice === true;
}
