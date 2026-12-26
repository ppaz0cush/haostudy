import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { transact, useEntities } from '@/data';
import {
  confidenceLabel,
  updateQuestions,
  type Confidence,
  type Id,
  type Question,
} from '@/domain';
import { EditableDocument } from '@/features/documents';
import { openHistory } from '@/features/history';
import type { PassageTarget } from '@/navigation';
import { formatShortcut, SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { Kbd } from '@/shared/ui/Kbd';
import { toast } from '@/shared/ui/toast';
import { BeginAttempt, UnfinishedAttempts } from './AttemptOffer';
import { questionActions } from './question-actions';
import { QuestionNote } from './QuestionNote';
import { RecallRating } from './RecallRating';

const TOUCH_INTERVAL = 60_000;

/** The stored answer, edited in place. It comes into existence with the first thing written. */
export function AnswerEditor({
  question,
  passage,
}: {
  question: Question;
  passage?: PassageTarget | null;
}) {
  return (
    <EditableDocument
      key={question.id}
      ownerId={question.id}
      documentId={question.answerDocumentId}
      onCreate={(answerDocumentId) =>
        transact({ label: 'Write answer', undoable: false }, (tx) =>
          updateQuestions(tx, [question.id], { answerDocumentId }),
        )
      }
      onEdited={() => {
        if (Date.now() - Date.parse(question.updatedAt) < TOUCH_INTERVAL) return;
        transact({ label: 'Edit answer', undoable: false }, (tx) =>
          updateQuestions(tx, [question.id], {}),
        );
      }}
      onOpenHistory={() => openHistory({ collection: 'questions', id: question.id })}
      placeholder="Write the answer you want to give in an interview"
      offersTemplates
      passage={passage}
    />
  );
}

/**
 * Keeps the answer hidden until it is asked for, then lets the reader rate their recall.
 * Give it a `key` with the question's id: every question starts hidden again.
 */
export function AnswerSection({
  question,
  passage,
}: {
  question: Question;
  /** Where to go in the answer, once it is revealed. */
  passage: PassageTarget | null;
}) {
  // Without an answer there is nothing to hide, only something to write.
  const [revealed, setRevealed] = useState(question.answerDocumentId === null);
  /** The review that was made since the answer was revealed. It may have been taken back since. */
  const [reviewId, setReviewId] = useState<Id | null>(null);
  const rating = useEntities((state) => state.questionReviews.get(reviewId ?? '')?.confidence);
  useShortcut(SHORTCUTS.reveal.keys, () => setRevealed(true), { enabled: !revealed });

  const hide = () => {
    setRevealed(false);
    // The attempt is over: revealing the answer again starts a new one.
    setReviewId(null);
  };
  const rate = (confidence: Confidence) => {
    const id = questionActions.rate(question.id, confidence, reviewId);
    if (!id) return;
    setReviewId(id);
    toast({
      title: `Recall rated “${confidenceLabel(confidence)}”`,
      action: { label: 'Undo', onClick: () => questionActions.removeReview(id) },
    });
  };

  if (!revealed) {
    return (
      <div>
        <UnfinishedAttempts questionId={question.id} />
        <button
          type="button"
          onClick={() => setRevealed(true)}
          className="flex h-28 w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line-strong text-fg-muted hover:border-accent hover:bg-hover hover:text-fg"
        >
          <span className="flex items-center gap-2 font-medium">
            <Eye size={15} aria-hidden />
            Reveal answer
            <Kbd>{formatShortcut(SHORTCUTS.reveal.keys)}</Kbd>
          </span>
          <span className="text-xs text-fg-faint">Answer it yourself first</span>
        </button>
        <div className="mt-2">
          <BeginAttempt questionId={question.id} />
        </div>
      </div>
    );
  }
  return (
    <div>
      <UnfinishedAttempts questionId={question.id} />
      <QuestionNote question={question} />
      <div className="mb-1 flex h-6 items-center justify-between">
        <h3 className="font-semibold">Answer</h3>
        {question.answerDocumentId ? (
          <Button size="sm" variant="ghost" icon={EyeOff} onClick={hide}>
            Hide
          </Button>
        ) : (
          <BeginAttempt questionId={question.id} />
        )}
      </div>
      <AnswerEditor question={question} passage={passage} />
      <div className="mt-5">
        <p className="mb-1.5 text-fg-muted">How well did you recall it?</p>
        <RecallRating value={rating ?? null} onRate={rate} />
      </div>
    </div>
  );
}
