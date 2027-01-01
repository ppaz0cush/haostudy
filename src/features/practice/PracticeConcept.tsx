import { PanelRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { loadDocument, useConcept, useEntities } from '@/data';
import { RATINGS, type Concept, type Id, type Rating } from '@/domain';
import { StoredReader } from '@/features/documents';
import { changeConcepts, PRIORITY_CHOICES, RESULT_CHOICES } from '@/features/fields';
import { openConcept } from '@/navigation';
import { formatShortcut, SHORTCUTS, useShortcut } from '@/shared/shortcuts';
import { cn } from '@/shared/lib/cn';
import { Button, IconButton } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { Segmented } from '@/shared/ui/controls';
import { COMES_AGAIN } from './labels';
import { MissedField } from './MissedField';
import { goOn, rate, type RunningPractice } from './running-practice';

interface PracticeConceptProps {
  running: RunningPractice;
  conceptId: Id;
  /** What he has rated it in this practice, after going back to it. */
  rating: Rating | undefined;
}

/** One concept: its name, then the answer, then how well he knew it. Give it a `key` with the concept and its place. */
export function PracticeConcept({ running, conceptId, rating }: PracticeConceptProps) {
  const concept = useConcept(conceptId);
  const [isShown, setShown] = useState(running.results[conceptId] !== undefined);
  const scroller = useRef<HTMLDivElement>(null);
  usePrefetchedPages(running.conceptIds.slice(running.index, running.index + PREFETCHED));
  // So that the arrow keys and Space move a long answer.
  useEffect(() => {
    if (isShown) scroller.current?.focus({ preventScroll: true });
  }, [isShown]);

  const isAsked = concept !== undefined && !isShown;
  useShortcut(SHORTCUTS.reveal.keys, () => setShown(true), { enabled: isAsked });
  useShortcut(SHORTCUTS.reveal.keys, goOn, { enabled: concept === undefined });
  useShortcut(
    RATINGS.map((_, index) => String(index + 1)),
    ({ key }) => {
      const chosen = RATINGS[Number(key) - 1];
      if (chosen) rate(chosen);
    },
    { enabled: concept !== undefined && isShown },
  );

  return (
    <>
      <div ref={scroller} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto outline-none">
        <div className="mx-auto w-full max-w-(--doc-width) px-6 pt-10 pb-10">
          {concept ? (
            <>
              <div className="relative">
                <h2 className="text-2xl leading-snug font-semibold whitespace-pre-line">
                  {concept.title}
                </h2>
                {isShown && (
                  <IconButton
                    icon={PanelRight}
                    label="Open its page beside, to change it"
                    onClick={() => openConcept(conceptId)}
                    className="absolute top-0.5 -right-8"
                  />
                )}
              </div>
              {/* Before, nothing else may be here, because it would help. */}
              {isShown && concept.otherNames.length > 0 && (
                <p className="mt-1 text-fg-muted">Also called {concept.otherNames.join(', ')}</p>
              )}
              {isShown && <Answer concept={concept} />}
            </>
          ) : (
            <EmptyState title="This concept was deleted" className="py-20" />
          )}
        </div>
      </div>
      <footer className="shrink-0 border-t border-line bg-panel py-3">
        <div className="mx-auto w-full max-w-(--doc-width) px-6">
          {!concept ? (
            <WideButton shortcut={SHORTCUTS.reveal.keys} onClick={goOn}>
              Go on
            </WideButton>
          ) : isShown ? (
            <RatingButtons value={rating} />
          ) : (
            <WideButton shortcut={SHORTCUTS.reveal.keys} onClick={() => setShown(true)}>
              Show answer
            </WideButton>
          )}
        </div>
      </footer>
    </>
  );
}

const WideButton = ({
  shortcut,
  onClick,
  children,
}: {
  shortcut: string;
  onClick: () => void;
  children: ReactNode;
}) => (
  <Button variant="primary" size="lg" onClick={onClick} className="h-12 w-full">
    {children}
    <kbd className="text-xs font-normal opacity-70">{formatShortcut(shortcut)}</kbd>
  </Button>
);

const RatingButtons = ({ value }: { value: Rating | undefined }) => (
  <div role="group" aria-label="How well did you know it?" className="grid grid-cols-3 gap-2">
    {RATINGS.map((rating, index) => {
      const { label, tone } = RESULT_CHOICES.find((choice) => choice.value === rating)!;
      return (
        <button
          key={rating}
          type="button"
          data-tone={tone}
          aria-pressed={rating === value}
          onClick={() => rate(rating)}
          className={cn(
            'h-12 rounded-md border border-line-strong leading-tight hover:border-tone-line hover:bg-tone-bg',
            rating === value && 'border-tone-solid bg-tone-bg',
          )}
        >
          <span className="font-semibold text-tone-fg">{label}</span>
          <kbd className="ml-2 text-xs text-fg-faint">{index + 1}</kbd>
          <span className="block text-xs text-fg-muted">{COMES_AGAIN[rating]}</span>
        </button>
      );
    })}
  </div>
);

function Answer({ concept }: { concept: Concept }) {
  const { id, documentId, priority } = concept;
  return (
    <>
      <div className="mt-5 border-t border-line pt-4">
        {documentId ? (
          <StoredReader documentId={documentId} />
        ) : (
          <p className="text-fg-muted">There is nothing on its page yet.</p>
        )}
      </div>
      <div className="mt-8 grid grid-cols-[5rem_1fr] items-start gap-x-3 gap-y-3 border-t border-line pt-4">
        <span className="pt-1.5 text-fg-muted">Missed</span>
        <MissedField key={id} concept={concept} />
        <span className="pt-1 text-fg-muted">Priority</span>
        <div>
          <Segmented
            label="Priority"
            value={priority}
            options={PRIORITY_CHOICES.map(({ value, label }) => ({ value, label }))}
            onValueChange={(next) =>
              changeConcepts([id], 'Set priority', { priority: next }, `priority:${id}`)
            }
          />
        </div>
      </div>
    </>
  );
}

/** Enough to go on for a while without a connection. */
const PREFETCHED = 10;

/** What is needed next is there before he asks for it, and what could not be loaded comes with the connection. */
function usePrefetchedPages(conceptIds: readonly Id[]): void {
  const documentIds = useEntities(({ concepts }) =>
    conceptIds.map((id) => concepts.get(id)?.documentId ?? '').join(' '),
  );
  useEffect(() => {
    const load = () => {
      for (const id of documentIds.split(' ')) if (id) void loadDocument(id);
    };
    load();
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
  }, [documentIds]);
}
