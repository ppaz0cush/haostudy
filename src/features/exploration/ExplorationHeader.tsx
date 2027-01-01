import { ArrowLeft, ChevronRight, CopyPlus } from 'lucide-react';
import { Link } from 'react-router';
import { useEntities } from '@/data';
import type { Direction, OwnLabel } from '@/domain';
import { routes } from '@/navigation';
import { LINE_WORDS } from '@/shared/config/space';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Segmented, Stepper } from '@/shared/ui/controls';
import { PageHeader } from '@/shared/ui/PageHeader';
import type { ExplorationCenter } from './exploration-center';
import { KindFilter } from './KindFilter';
import { MAX_DEPTH, type useExplorationUrl } from './use-exploration-url';

const DIRECTIONS: readonly { value: Direction; label: string; title: string }[] = [
  { value: 'any', label: 'All', title: `${LINE_WORDS.title} in both directions` },
  { value: 'outgoing', label: 'Outgoing', title: 'What this concept uses or leads to' },
  { value: 'incoming', label: 'Incoming', title: 'What uses or leads to this concept' },
];

/** How many visited concepts are shown before the current one. */
const TRAIL_LENGTH = 3;

interface ExplorationHeaderProps {
  center: ExplorationCenter;
  shown: number;
  total: number;
  url: ReturnType<typeof useExplorationUrl>;
  findLabels: () => OwnLabel[];
  onSave: (anchor: HTMLElement) => void;
}

export function ExplorationHeader({
  center,
  shown,
  total,
  url,
  findLabels,
  onSave,
}: ExplorationHeaderProps) {
  const concepts = useEntities((state) => state.concepts);
  const questions = useEntities((state) => state.questions);
  const board = useEntities((state) => state.boards.get(url.fromBoardId ?? ''));
  /** A question is on the canvas, but is not one of the concepts. */
  const others = center.type === 'question' ? 1 : 0;

  return (
    <PageHeader
      title={
        <div className="flex min-w-0 items-center gap-1.5">
          {board && (
            <Link
              to={routes.board(board.id)}
              title="Back to the board as it was"
              className="mr-1 flex h-6 shrink-0 items-center gap-1 rounded-md bg-active px-2 text-xs font-medium text-fg-muted hover:text-fg"
            >
              <ArrowLeft size={13} aria-hidden />
              {board.name}
            </Link>
          )}
          {url.trail.slice(-TRAIL_LENGTH).map((id) => (
            <span
              key={id}
              className="flex min-w-0 shrink-[3] items-center gap-1 text-fg-faint @max-6xl:hidden"
            >
              <button
                type="button"
                className="truncate hover:text-fg"
                onClick={() => url.exploreFrom(id)}
              >
                {(concepts.get(id) ?? questions.get(id))?.title}
              </button>
              <ChevronRight size={12} aria-hidden className="shrink-0" />
            </span>
          ))}
          <h1 title={center.title} className="truncate text-lg font-semibold">
            {center.title}
          </h1>
        </div>
      }
      meta={
        shown < total
          ? `closest ${shown - others} of ${total - others} concepts`
          : plural(shown - 1, center.type === 'question' ? 'concept' : 'connected concept')
      }
      actions={
        <>
          <Stepper
            label="Steps"
            value={url.depth}
            min={1}
            max={MAX_DEPTH}
            format={(steps) => plural(steps, 'step')}
            onValueChange={url.setDepth}
          />
          <Segmented
            label="Direction"
            value={url.direction}
            options={DIRECTIONS}
            onValueChange={url.setDirection}
          />
          <KindFilter centerId={center.id} findLabels={findLabels} />
          <Button
            size="sm"
            icon={CopyPlus}
            title="Keep these concepts and their arrangement as a board"
            onClick={(event) => onSave(event.currentTarget)}
          >
            Save as board
          </Button>
        </>
      }
    />
  );
}
