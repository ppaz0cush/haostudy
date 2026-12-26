import { RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useEntities } from '@/data';
import { confidenceLabel, isWeak, readinessOf } from '@/domain';
import {
  startPractice,
  usePracticeSession,
  useSessionReviews,
  type PracticeSession,
} from '@/features/questions';
import { PeekLink, routes, setPeekList } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { LevelMeter } from '@/shared/ui/LevelMeter';
import { ConfidenceBar } from './ConfidenceBar';

/** What a finished session showed, and what to do about it. */
export function PracticeSummary({ session }: { session: PracticeSession }) {
  const navigate = useNavigate();
  const questions = useEntities((state) => state.questions);
  const reviews = useSessionReviews(session);
  const items = session.questionIds.flatMap((id) => {
    const question = questions.get(id);
    return question ? [{ question, confidence: reviews.get(id)?.confidence ?? null }] : [];
  });
  const again = items.filter(isWeak).map(({ question }) => question.id);
  const skipped = items.filter(({ confidence }) => confidence === null).length;
  const { byConfidence } = readinessOf(
    items.map(({ question, confidence }) => ({ ...question, confidence })),
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-(--doc-width) px-6 pt-14 pb-16">
        <h1 className="text-2xl font-semibold">Session finished</h1>
        <p className="mt-1 text-fg-muted">
          {session.title}: {plural(items.length - skipped, 'question')} rated
          {skipped > 0 && `, ${skipped} skipped`}
        </p>
        <ConfidenceBar byConfidence={byConfidence} className="mt-5 h-3" />
        <div className="mt-6 flex gap-2">
          {again.length > 0 && (
            <Button
              variant="primary"
              icon={RotateCcw}
              onClick={() => startPractice(session.title, again)}
            >
              Practice {again.length} again
            </Button>
          )}
          <Button
            variant={again.length > 0 ? 'default' : 'primary'}
            onClick={() => {
              void navigate(routes.revision);
              usePracticeSession.setState({ session: null });
            }}
          >
            Done
          </Button>
        </div>
        <ul className="mt-8">
          {items.map(({ question, confidence }) => (
            <li
              key={question.id}
              className="-mx-2 flex min-h-8 items-center gap-3 rounded-md px-2 py-1 hover:bg-hover"
            >
              <LevelMeter
                level={confidence}
                label={confidence === null ? 'Skipped' : confidenceLabel(confidence)}
              />
              <PeekLink
                item={{ type: 'question', id: question.id }}
                onClick={() =>
                  setPeekList(
                    'question',
                    items.map((item) => item.question.id),
                  )
                }
                className="min-w-0 flex-1 whitespace-pre-line"
              >
                {question.title}
              </PeekLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
