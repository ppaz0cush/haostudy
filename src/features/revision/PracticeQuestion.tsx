import { ArrowLeft, Pencil, SkipForward, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { loadDocument, useEntities, useQuestion } from '@/data';
import { confidenceLabel, type Confidence, type Id, type Question } from '@/domain';
import { StoredReader } from '@/features/documents';
import { PriorityBadge, ReferenceLinks, StatusBadge } from '@/features/knowledge';
import {
  AnswerEditor,
  finishQuestion,
  previousQuestion,
  questionActions,
  QuestionNote,
  RecallRating,
  RelatedKnowledge,
  sketchAttempt,
  useSessionReviews,
  type PracticeSession,
} from '@/features/questions';
import { TopicTags } from '@/features/topics';
import { routes } from '@/navigation';
import { formatShortcut, SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { Textarea } from '@/shared/ui/Input';
import { Kbd } from '@/shared/ui/Kbd';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { ValueButton } from '@/shared/ui/Property';
import { RelativeTime } from '@/shared/ui/RelativeTime';

interface PracticeQuestionProps {
  session: PracticeSession;
  questionId: Id;
}

/** One question: think, reveal, rate. Give it a `key` with the session and the position in it. */
export function PracticeQuestion({ session, questionId }: PracticeQuestionProps) {
  const navigate = useNavigate();
  const question = useQuestion(questionId);
  const earlierReview = useSessionReviews(session).get(questionId);
  const earlier = session.results[questionId];
  // Also when the rating was undone: whoever goes back then wants to rate again.
  const [revealed, setRevealed] = useState(earlier !== undefined && earlier !== 'skipped');
  const { index, questionIds, attempt = '' } = session;
  /** Whether the keys belong to the attempt. */
  const [isWriting, setWriting] = useState(false);
  const [hasTyped, setTyped] = useState(false);
  usePrefetchedAnswers(questionIds.slice(index, index + 2));

  const reveal = () => setRevealed(true);
  const skip = () => finishQuestion('skipped');
  const rate = (confidence: Confidence) => {
    // Going back to a question is meant to correct it, and its answer is visible already.
    const reviewId = questionActions.rate(questionId, confidence, earlierReview?.id, {
      atAnyTime: true,
    });
    if (reviewId) finishQuestion({ reviewId });
  };
  useShortcut(SHORTCUTS.reveal.keys, reveal, { enabled: !revealed });
  useShortcut(SHORTCUTS.revealWhileWriting.keys, reveal, { enabled: !revealed, inInputs: true });
  useShortcut(SHORTCUTS.skip.keys, skip);
  useShortcut(SHORTCUTS.back.keys, previousQuestion, { enabled: index > 0 });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 px-3">
        <IconButton
          icon={X}
          label="Leave; the session can be continued later"
          onClick={() => void navigate(routes.revision)}
        />
        <h1 className="truncate font-medium">{session.title}</h1>
        <span className="text-fg-faint tabular-nums">
          {index + 1} / {questionIds.length}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <Button
            size="sm"
            variant="ghost"
            icon={ArrowLeft}
            disabled={index === 0}
            onClick={previousQuestion}
          >
            Back
          </Button>
          <Button size="sm" variant="ghost" icon={SkipForward} onClick={skip}>
            Skip
            <Kbd>
              {formatShortcut(
                isWriting && !revealed
                  ? `${SHORTCUTS.leaveAttempt.keys} ${SHORTCUTS.skip.keys}`
                  : SHORTCUTS.skip.keys,
              )}
            </Kbd>
          </Button>
        </div>
      </header>
      <div
        role="progressbar"
        aria-label="Progress"
        aria-valuemin={0}
        aria-valuemax={questionIds.length}
        aria-valuenow={index}
        className="h-0.5 shrink-0 bg-active"
      >
        <div
          className="h-full bg-accent transition-[width] duration-200"
          style={{ width: `${(index / questionIds.length) * 100}%` }}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-(--doc-width) px-6 pt-10 pb-10">
          {question ? (
            <>
              <QuestionFacts question={question} />
              <h2 className="mt-2.5 text-2xl leading-snug font-semibold">{question.title}</h2>
              <ReferenceLinks references={question.references} />
              {revealed ? (
                <Answer question={question} attempt={attempt.trim()} />
              ) : (
                <Textarea
                  aria-label="Your attempt"
                  rows={5}
                  // Whoever starts to type writes, instead of skipping questions with the letters of his answer.
                  autoFocus
                  data-yields={attempt === '' ? keysLeftToThePage(hasTyped) : undefined}
                  value={attempt}
                  onChange={(event) => {
                    setTyped(true);
                    sketchAttempt(event.target.value);
                  }}
                  onFocus={() => setWriting(true)}
                  onBlur={() => setWriting(false)}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                    // A key that is still held down was meant for the question before.
                    if (event.repeat && attempt === '') event.preventDefault();
                  }}
                  placeholder="Say it out loud, or sketch your answer here. It disappears once you have rated yourself."
                  className="mt-6 px-3 py-2.5 leading-normal"
                />
              )}
            </>
          ) : (
            <EmptyState title="This question was deleted" className="py-20" />
          )}
        </div>
      </div>
      <footer className="shrink-0 border-t border-line bg-panel py-3">
        <div className="mx-auto w-full max-w-(--doc-width) px-6">
          {revealed ? (
            <RecallRating value={earlierReview?.confidence ?? null} onRate={rate} />
          ) : (
            <Button
              variant="primary"
              size="lg"
              disabled={!question}
              onClick={reveal}
              className="h-9 w-full"
            >
              Reveal answer
              <kbd className="text-xs font-normal opacity-70">
                {formatShortcut(
                  isWriting && attempt !== ''
                    ? SHORTCUTS.revealWhileWriting.keys
                    : SHORTCUTS.reveal.keys,
                )}
              </kbd>
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}

/**
 * The quick way through many questions works from the empty field, too: Space, a number, and the arrow or undo to
 * correct it. Undo belongs to the field as soon as something was typed in it, even if that is gone again.
 */
const keysLeftToThePage = (hasTyped: boolean): string =>
  [SHORTCUTS.reveal, SHORTCUTS.back, ...(hasTyped ? [] : [SHORTCUTS.undo, SHORTCUTS.redo])]
    .map(({ keys }) => keys)
    .join(' ');

function QuestionFacts({ question }: { question: Question }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="flex gap-1">
        <TopicTags ids={question.topicIds} linked />
      </span>
      <ValueButton
        label="Priority"
        onOpen={(anchor) =>
          questionActions.choosePriority(anchor, [question.id], question.priority)
        }
      >
        <PriorityBadge priority={question.priority} />
      </ValueButton>
      <span className="ml-auto flex items-center gap-2 text-xs text-fg-faint">
        {/* Away from the topics, which look the same. */}
        <ValueButton
          label="Status"
          onOpen={(anchor) => questionActions.chooseStatus(anchor, [question.id], question.status)}
        >
          <StatusBadge status={question.status} />
        </ValueButton>
        {question.lastReviewedAt ? (
          <RelativeTime at={question.lastReviewedAt} />
        ) : (
          'Not reviewed yet'
        )}
        <LevelMeter level={question.confidence} label={confidenceLabel(question.confidence)} />
      </span>
    </div>
  );
}

function Answer({ question, attempt }: { question: Question; attempt: string }) {
  const [editing, setEditing] = useState(question.answerDocumentId === null);
  return (
    <>
      {attempt && (
        <section aria-label="Your attempt" className="mt-6 rounded-lg bg-hover px-3.5 py-2.5">
          <h3 className="mb-0.5 text-xs font-medium text-fg-faint">Your attempt</h3>
          <p className="whitespace-pre-wrap">{attempt}</p>
        </section>
      )}
      <div className="mt-6">
        <QuestionNote question={question} />
      </div>
      <section aria-label="Answer">
        <div className="mb-1 flex h-6 items-center justify-between">
          <h3 className="font-semibold">Answer</h3>
          {!editing && (
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
        </div>
        {editing || !question.answerDocumentId ? (
          <AnswerEditor question={question} />
        ) : (
          <StoredReader documentId={question.answerDocumentId} />
        )}
      </section>
      <section aria-label="Related knowledge" className="mt-6 border-t border-line pt-3">
        <h3 className="mb-1.5 font-semibold">Related knowledge</h3>
        <RelatedKnowledge question={question} />
      </section>
    </>
  );
}

/** Loads the answers that are needed next, so that revealing them does not wait. */
function usePrefetchedAnswers(questionIds: readonly Id[]): void {
  const documentIds = useEntities((state) =>
    questionIds.map((id) => state.questions.get(id)?.answerDocumentId ?? '').join(' '),
  );
  useEffect(() => {
    for (const id of documentIds.split(' ')) if (id) void loadDocument(id);
  }, [documentIds]);
}
