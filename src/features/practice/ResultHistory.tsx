import { X } from 'lucide-react';
import { transact, undoHandle, useEntities } from '@/data';
import { takeBackResult, type Concept, type PracticeResult } from '@/domain';
import { ResultBadge } from '@/features/fields';
import { IconButton } from '@/shared/ui/Button';
import { DetailSection } from '@/shared/ui/DetailPage';
import { RelativeTime } from '@/shared/ui/RelativeTime';
import { toast } from '@/shared/ui/toast';

/** Every time that he has practiced it, the last one first. */
export function ResultHistory({ concept: { id } }: { concept: Concept }) {
  const all = useEntities((state) => state.practiceResults);
  const results = [...all.values()]
    .filter(({ conceptId, rating }) => conceptId === id && rating !== null)
    .toSorted((a, b) => b.practicedAt.localeCompare(a.practicedAt));
  if (results.length === 0) return null;
  return (
    <DetailSection title={`Practiced ${results.length === 1 ? 'once' : `${results.length} times`}`}>
      <ul>
        {results.map((result) => (
          <li
            key={result.id}
            className="group -mx-2 flex h-7 items-center gap-3 rounded-md px-2 hover:bg-hover"
          >
            <span className="w-14">
              <ResultBadge result={result.rating!} />
            </span>
            <RelativeTime at={result.practicedAt} className="text-fg-muted" />
            <IconButton
              icon={X}
              size="sm"
              label="Take this result away"
              onClick={() => takeAway(result)}
              className="ml-auto opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            />
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}

function takeAway({ id }: PracticeResult): void {
  transact({ label: 'Take a result away' }, (tx) => takeBackResult(tx, id));
  toast({ title: 'The result is gone', action: { label: 'Undo', onClick: undoHandle() } });
}
