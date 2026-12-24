import { ArrowLeft, ChevronRight, CopyPlus, Spline } from 'lucide-react';
import { Link } from 'react-router';
import { selectRelationshipTypes, useEntities } from '@/data';
import type { Direction, Id } from '@/domain';
import { routes } from '@/navigation';
import { plural } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { Segmented, Stepper } from '@/shared/ui/controls';
import { ChoiceList, FilterButton } from '@/shared/ui/FilterButton';
import { openPopover } from '@/shared/ui/overlays';
import { PageHeader } from '@/shared/ui/PageHeader';
import type { ExplorationCenter } from './exploration-center';
import { MAX_DEPTH, useExplorationUrl } from './use-exploration-url';

const DIRECTIONS: readonly { value: Direction; label: string; title: string }[] = [
  { value: 'any', label: 'All', title: 'Connections in both directions' },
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
  onSave: (anchor: HTMLElement) => void;
}

export function ExplorationHeader({ center, shown, total, url, onSave }: ExplorationHeaderProps) {
  const concepts = useEntities((state) => state.concepts);
  const questions = useEntities((state) => state.questions);
  const types = useEntities(selectRelationshipTypes);
  const board = useEntities((state) => state.boards.get(url.fromBoardId ?? ''));
  const { typeIds, setTypeIds } = url;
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
          <FilterButton
            icon={Spline}
            label="Kind"
            summary={typeIds
              .flatMap((id) => types.find((type) => type.id === id)?.name ?? [])
              .join(', ')}
            onOpen={(anchor) => openPopover(anchor, () => <KindFilter centerId={center.id} />)}
            onClear={() => setTypeIds([])}
          />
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

function KindFilter({ centerId }: { centerId: Id }) {
  const { typeIds, setTypeIds } = useExplorationUrl(centerId);
  const types = useEntities(selectRelationshipTypes);
  return (
    <ChoiceList
      options={types.map((type) => ({ value: type.id, label: type.name, tone: type.color }))}
      value={typeIds}
      onChange={setTypeIds}
    />
  );
}
