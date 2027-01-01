import type { MouseEvent } from 'react';
import {
  readDrawingsThen,
  readVersion,
  textIdOf,
  useDocument,
  type DrawingThen,
} from '@/data';
import type { Id } from '@/domain';
import { DocumentReader, StoredReader } from '@/features/documents';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { formatDateTime, plural } from '@/shared/lib/format';
import { Loading, LoadProblem } from '@/shared/ui/feedback';
import { EarlierDrawing } from './DrawingHistory';
import { restorePageVersion } from './version-actions';
import { VersionBrowser } from './VersionBrowser';

/** The earlier texts of a concept, with their drawings as they were. */
export function TextHistory({
  conceptId,
  onOpenDrawing,
}: {
  conceptId: Id;
  onOpenDrawing: (id: Id) => void;
}) {
  const id = textIdOf(conceptId);
  const present = useDocument(id);
  const writtenAt = present.status === 'ready' ? present.value.updatedAt : present.status;

  // The canvas would open below this dialog, and it only knows the present drawing.
  const openDrawing = (event: MouseEvent) => {
    const picture = (event.target as Element).closest<HTMLElement>('[data-picture-of]');
    if (!picture) return;
    event.stopPropagation();
    onOpenDrawing(picture.dataset.pictureOf!);
  };

  return (
    <VersionBrowser
      table="documents"
      id={id}
      trigger={`${id} ${writtenAt}`}
      onRestore={(revision) => restorePageVersion(conceptId, revision)}
    >
      {(revision) => (
        <div onClickCapture={openDrawing}>
          {revision === null ? (
            <StoredReader documentId={id} showsEverything />
          ) : (
            <EarlierPage key={revision} conceptId={conceptId} revision={revision} />
          )}
        </div>
      )}
    </VersionBrowser>
  );
}

function EarlierPage({ conceptId, revision }: { conceptId: Id; revision: number }) {
  const { value, problem, reload } = useLoaded(revision, async () => {
    const [text, drawings] = await Promise.all([
      readVersion('documents', textIdOf(conceptId), revision),
      readDrawingsThen(conceptId, revision),
    ]);
    return { text, drawings };
  });
  if (problem) return <LoadProblem reason={problem} onRetry={reload} />;
  if (!value) return <Loading />;
  const { text, drawings } = value;
  const different = sayWhatIsDifferent(drawings);
  return (
    <>
      {different && <p className="mb-3 text-xs text-fg-faint">{different}</p>}
      <DocumentReader
        blocks={text.blocks}
        showsEverything
        drawingAsItWas={(id) => {
          const then = drawings.find((drawing) => drawing.id === id);
          return typeof then?.revision !== 'number' ? undefined : (
            <button
              type="button"
              data-picture-of={id}
              aria-label="Show the versions of this drawing"
              className="block max-w-full cursor-pointer rounded-md hover:ring-1 hover:ring-line-strong"
            >
              <EarlierDrawing id={id} revision={then.revision} />
            </button>
          );
        }}
      />
    </>
  );
}

/** What of the page is not as it was at that time. Undefined when everything is. */
function sayWhatIsDifferent(drawings: readonly DrawingThen[]): string | undefined {
  const gone = drawings.filter(({ writtenAt }) => writtenAt === null);
  const others = drawings.flatMap(({ isExact, writtenAt }) => (isExact ? [] : (writtenAt ?? [])));
  const sentences = [
    others.length > 0 &&
      `${plural(others.length, 'drawing')} of that time ${others.length === 1 ? 'was' : 'were'} not kept, so you see how ${others.length === 1 ? 'it' : 'they'} looked on ${others.map(formatDateTime).join(', ')}.`,
    gone.length > 0 &&
      `${plural(gone.length, 'drawing')} ${gone.length === 1 ? 'was' : 'were'} deleted for good and cannot come back.`,
  ].filter(Boolean);
  return sentences.join(' ') || undefined;
}
