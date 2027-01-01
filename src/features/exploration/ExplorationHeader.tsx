import { ChevronRight } from 'lucide-react';
import { useEntities } from '@/data';
import type { Concept, Direction, OwnLabel } from '@/domain';
import { nameOf } from '@/features/concepts';
import { plural } from '@/shared/lib/format';
import { Segmented, Stepper } from '@/shared/ui/controls';
import { PageHeader } from '@/shared/ui/PageHeader';
import { KindFilter } from './KindFilter';
import { MAX_DEPTH, type useExplorationUrl } from './use-exploration-url';

const DIRECTIONS: readonly { value: Direction; label: string; title: string }[] = [
  { value: 'any', label: 'All', title: 'Lines in both directions' },
  { value: 'outgoing', label: 'Outgoing', title: 'What this concept uses or leads to' },
  { value: 'incoming', label: 'Incoming', title: 'What uses or leads to this concept' },
];

/** How many visited concepts are shown before the current one. */
const TRAIL_LENGTH = 3;

interface ExplorationHeaderProps {
  center: Concept;
  shown: number;
  total: number;
  url: ReturnType<typeof useExplorationUrl>;
  findLabels: () => OwnLabel[];
}

export function ExplorationHeader({
  center,
  shown,
  total,
  url,
  findLabels,
}: ExplorationHeaderProps) {
  const concepts = useEntities((state) => state.concepts);

  /** Without what was deleted since. */
  const passed = url.trail.flatMap((id) => concepts.get(id) ?? []);

  return (
    <PageHeader
      title={
        <div className="flex min-w-0 items-center gap-1.5">
          {passed.slice(-TRAIL_LENGTH).map(({ id, title }) => (
            <span
              key={id}
              className="flex min-w-0 shrink-[3] items-center gap-1 text-fg-faint @max-6xl:hidden"
            >
              <button
                type="button"
                className="truncate hover:text-fg"
                onClick={() => url.exploreFrom(id)}
              >
                {nameOf({ title })}
              </button>
              <ChevronRight size={12} aria-hidden className="shrink-0" />
            </span>
          ))}
          <h1 title={center.title} className="truncate text-lg font-semibold">
            {nameOf(center)}
          </h1>
        </div>
      }
      meta={
        shown < total
          ? `closest ${shown} of ${total} concepts`
          : plural(shown - 1, 'connected concept')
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
        </>
      }
    />
  );
}
