import { readVersion, retryDrawing, useDrawing } from '@/data';
import type { Id } from '@/domain';
import { DrawingPicture } from '@/features/drawings';
import { Button } from '@/shared/ui/Button';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { EmptyState, Loading, LoadProblem } from '@/shared/ui/feedback';
import { restoreDrawing } from './version-actions';
import { VersionBrowser } from './VersionBrowser';

/** The earlier versions of the drawings in a text, one drawing at a time. */
export function DrawingHistory({
  ids,
  chosen,
  onChoose,
}: {
  ids: readonly Id[];
  chosen: Id;
  onChoose: (id: Id) => void;
}) {
  return (
    <>
      {ids.length > 1 && (
        <div
          role="group"
          aria-label="Drawings"
          className="flex max-h-24 shrink-0 flex-wrap gap-1 overflow-y-auto border-b border-line px-4 py-2"
        >
          {ids.map((id, index) => (
            <Button
              key={id}
              size="sm"
              variant={id === chosen ? 'default' : 'ghost'}
              aria-pressed={id === chosen}
              onClick={() => onChoose(id)}
            >
              Drawing {index + 1}
            </Button>
          ))}
        </div>
      )}
      <VersionsOfDrawing key={chosen} id={chosen} />
    </>
  );
}

function VersionsOfDrawing({ id }: { id: Id }) {
  const present = useDrawing(id);
  const drawnAt = present.status === 'ready' ? present.value.updatedAt : present.status;
  return (
    <VersionBrowser
      table="drawings"
      id={id}
      trigger={`${id} ${drawnAt}`}
      onRestore={(revision) => restoreDrawing(id, revision)}
    >
      {(revision) => {
        if (revision !== null) return <EarlierDrawing key={revision} id={id} revision={revision} />;
        if (present.status === 'ready') return <DrawingPicture content={present.value.content} />;
        if (present.status === 'loading') return <Loading />;
        if (present.status === 'missing') {
          return <EmptyState title="This drawing is no longer stored" />;
        }
        return <LoadProblem reason={present.message} onRetry={() => retryDrawing(id)} />;
      }}
    </VersionBrowser>
  );
}

export function EarlierDrawing({ id, revision }: { id: Id; revision: number }) {
  const { value, problem, reload } = useLoaded(revision, () =>
    readVersion('drawings', id, revision),
  );
  if (problem) return <LoadProblem reason={problem} onRetry={reload} />;
  return value ? <DrawingPicture content={value.content} /> : <Loading />;
}
