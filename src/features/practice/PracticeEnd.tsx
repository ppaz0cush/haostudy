import { RotateCcw } from 'lucide-react';
import { useEntities } from '@/data';
import { RATINGS, type Id, type Rating } from '@/domain';
import { RESULT_CHOICES } from '@/features/fields';
import { Button } from '@/shared/ui/Button';
import { countRatings, repeat, stop, type RunningPractice } from './running-practice';

/** How many of each, and once more with what was not good. */
export function PracticeEnd({
  running,
  ratings,
}: {
  running: RunningPractice;
  ratings: ReadonlyMap<Id, Rating>;
}) {
  const concepts = useEntities((state) => state.concepts);
  const counts = countRatings(ratings.values());
  const again = running.conceptIds.filter(
    (id) => concepts.has(id) && ratings.has(id) && ratings.get(id) !== 'good',
  );
  return (
    <div className="mx-auto w-full max-w-(--doc-width) px-6 pt-14">
      <h1 className="text-2xl font-semibold">Done: {ratings.size} practiced</h1>
      <p className="mt-3 flex gap-5 text-base">
        {RATINGS.map((rating) => {
          const { label, tone } = RESULT_CHOICES.find(({ value }) => value === rating)!;
          return (
            <span key={rating} data-tone={tone} className="font-semibold text-tone-fg tabular-nums">
              {counts[rating]} {label}
            </span>
          );
        })}
      </p>
      <div className="mt-7 flex gap-2">
        {again.length > 0 && (
          <Button
            variant="primary"
            size="lg"
            icon={RotateCcw}
            autoFocus
            onClick={() => repeat(again)}
          >
            {again.length === 1
              ? 'Repeat the one that was not good'
              : `Repeat the ${again.length} that were not good`}
          </Button>
        )}
        <Button
          variant={again.length > 0 ? 'default' : 'primary'}
          size="lg"
          autoFocus={again.length === 0}
          onClick={() => stop(running)}
        >
          Done
        </Button>
      </div>
    </div>
  );
}
