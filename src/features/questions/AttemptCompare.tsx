import { useEntities } from '@/data';
import { confidenceLabel, type Attempt, type Confidence, type Question } from '@/domain';
import { StoredReader } from '@/features/documents';
import { formatDuration } from '@/shared/lib/format';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { AnswerReader } from './AnswerReader';
import { AttemptQuestion } from './AttemptQuestion';
import { NoteField } from './QuestionNote';
import { RecallRating } from './RecallRating';

interface AttemptCompareProps {
  question: Question;
  attempt: Attempt;
  /** False for what was rated earlier. */
  canRate: boolean;
  onRate: (confidence: Confidence) => void;
}

/** What was written from memory next to the answer. In a narrow window, one comes after the other. */
export function AttemptCompare({ question, attempt, canRate, onRate }: AttemptCompareProps) {
  const review = useEntities((state) => state.questionReviews.get(attempt.reviewId ?? ''));

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line px-6">
        <AttemptQuestion question={question} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto @4xl:grid @4xl:grid-cols-2 @4xl:overflow-hidden">
        <section
          aria-label="Your attempt"
          tabIndex={0}
          className="px-6 pt-3 pb-8 @4xl:overflow-y-auto @4xl:border-r @4xl:border-line"
        >
          <div className="mb-1 flex h-6 items-center justify-between gap-3">
            <h3 className="font-semibold">Your attempt</h3>
            <span className="truncate text-xs text-fg-faint">
              <RelativeTime at={attempt.createdAt} /> · took {formatDuration(attempt.seconds)}
              {attempt.plannedMinutes !== null && `, planned ${attempt.plannedMinutes} min`}
            </span>
          </div>
          {attempt.documentId ? (
            <StoredReader documentId={attempt.documentId} />
          ) : (
            <p className="text-fg-faint">Nothing was written.</p>
          )}
        </section>
        <div
          role="region"
          aria-label="What to compare with"
          tabIndex={0}
          className="px-6 pt-3 pb-8 @max-4xl:border-t @max-4xl:border-line @4xl:overflow-y-auto"
        >
          <AnswerReader question={question} />
        </div>
      </div>
      <footer className="grid shrink-0 gap-x-6 gap-y-2 border-t border-line bg-panel px-6 py-3 @4xl:grid-cols-2 @4xl:items-center">
        <NoteField question={question} className="max-h-32" />
        {canRate || !review ? (
          <RecallRating value={review?.confidence ?? null} onRate={onRate} />
        ) : (
          <p className="flex items-center gap-2 text-fg-muted">
            <LevelMeter level={review.confidence} label={confidenceLabel(review.confidence)} />
            Rated “{confidenceLabel(review.confidence)}”
            <RelativeTime at={review.reviewedAt} className="text-fg-faint" />
          </p>
        )}
      </footer>
    </div>
  );
}
