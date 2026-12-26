import { useState } from 'react';
import { Link } from 'react-router';
import { selectAttemptsByQuestion, selectReviewsByQuestion, useEntities } from '@/data';
import { confidenceLabel, type Id, type QuestionReview } from '@/domain';
import { routes } from '@/navigation';
import { formatDuration } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { RelativeTime } from '@/shared/ui/RelativeTime';

const NONE: readonly QuestionReview[] = [];
const INITIALLY_SHOWN = 4;

/** Every recorded recall, latest first. */
export function ReviewHistory({ questionId }: { questionId: Id }) {
  const reviews = useEntities(selectReviewsByQuestion).get(questionId) ?? NONE;
  const attempts = useEntities(selectAttemptsByQuestion).get(questionId);
  const [showAll, setShowAll] = useState(false);
  if (reviews.length === 0) return <p className="text-fg-faint">Not reviewed yet.</p>;
  const sorted = reviews.toSorted((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
  return (
    <ul>
      {(showAll ? sorted : sorted.slice(0, INITIALLY_SHOWN)).map((review) => (
        <li key={review.id} className="flex h-6 items-center gap-3">
          <RelativeTime at={review.reviewedAt} className="w-20 text-fg-muted" />
          <LevelMeter level={review.confidence} label={confidenceLabel(review.confidence)} />
          {confidenceLabel(review.confidence)}
          {attempts
            ?.filter(({ reviewId }) => reviewId === review.id)
            .map(({ id, seconds }) => (
              <Link
                key={id}
                to={routes.attempt(questionId, id)}
                className="ml-auto text-accent hover:underline"
              >
                Attempt, {formatDuration(seconds)}
              </Link>
            ))}
        </li>
      ))}
      {!showAll && sorted.length > INITIALLY_SHOWN && (
        <li>
          <Button size="sm" variant="ghost" className="-ml-2" onClick={() => setShowAll(true)}>
            Show all {sorted.length}
          </Button>
        </li>
      )}
    </ul>
  );
}
