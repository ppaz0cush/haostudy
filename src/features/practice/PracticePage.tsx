import { ArrowLeft, GraduationCap, X } from 'lucide-react';
import { Link } from 'react-router';
import { routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { ORDER_LABELS } from './labels';
import { PracticeConcept } from './PracticeConcept';
import { PracticeEnd } from './PracticeEnd';
import { goBack, stop, usePractice, useRatings, type RunningPractice } from './running-practice';

/** `/practice`, only in Tech: one concept at a time. */
export function PracticePage() {
  const running = usePractice((state) => state.running);
  useDocumentTitle(running ? `Practice: ${running.title}` : 'Practice');
  if (running) return <Practice running={running} />;
  return (
    <EmptyState
      icon={GraduationCap}
      title="Nothing is being practiced"
      description="Every table view has a button that begins it."
      action={
        <Link to={routes.start} className="text-accent hover:underline">
          Show my folders
        </Link>
      }
      className="flex-1"
    />
  );
}

function Practice({ running }: { running: RunningPractice }) {
  const { title, order, conceptIds, index } = running;
  const ratings = useRatings(running);
  const conceptId = conceptIds[index];
  useShortcut(SHORTCUTS.back.keys, goBack, { enabled: index > 0 });
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-11 shrink-0 items-center gap-2 px-3">
        {conceptId && (
          <Button size="sm" variant="ghost" icon={X} onClick={() => stop(running)}>
            Stop
          </Button>
        )}
        <span className="truncate font-medium">{title}</span>
        <span className="shrink-0 text-fg-muted">{ORDER_LABELS[order]}</span>
        <span className="ml-auto shrink-0 text-fg-muted tabular-nums">
          {conceptId && `${index + 1} of ${conceptIds.length}`}
        </span>
        <Button size="sm" variant="ghost" icon={ArrowLeft} disabled={index === 0} onClick={goBack}>
          Back
        </Button>
      </header>
      <div
        role="progressbar"
        aria-label="Progress"
        aria-valuemin={0}
        aria-valuemax={conceptIds.length}
        aria-valuenow={index}
        className="h-0.5 shrink-0 bg-active"
      >
        <div
          className="h-full bg-accent transition-[width] duration-200"
          style={{ width: `${(index / conceptIds.length) * 100}%` }}
        />
      </div>
      {conceptId ? (
        <PracticeConcept
          // Another tab can begin another practice.
          key={`${order} ${index} ${conceptId}`}
          running={running}
          conceptId={conceptId}
          rating={ratings.get(conceptId)}
        />
      ) : (
        <PracticeEnd running={running} ratings={ratings} />
      )}
    </div>
  );
}
