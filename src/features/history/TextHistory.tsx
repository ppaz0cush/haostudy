import type { MouseEvent } from 'react';
import { readVersion, textIdOf, useDocument, type TextOwner } from '@/data';
import { referencedDrawingIds, type Id } from '@/domain';
import { DocumentReader, StoredReader } from '@/features/documents';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { Loading, LoadProblem } from '@/shared/ui/feedback';
import { restoreTextVersion } from './version-actions';
import { VersionBrowser } from './VersionBrowser';

/** The earlier texts of a concept or question. */
export function TextHistory({
  owner,
  onOpenDrawing,
}: {
  owner: TextOwner;
  onOpenDrawing: (id: Id) => void;
}) {
  const id = textIdOf(owner);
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
      onRestore={(revision) => restoreTextVersion(owner, revision)}
    >
      {(revision) => (
        <div onClickCapture={openDrawing}>
          {revision === null ? (
            <StoredReader documentId={id} showsEverything />
          ) : (
            <EarlierText key={revision} id={id} revision={revision} />
          )}
        </div>
      )}
    </VersionBrowser>
  );
}

function EarlierText({ id, revision }: { id: Id; revision: number }) {
  const { value, problem, reload } = useLoaded(revision, () =>
    readVersion('documents', id, revision),
  );
  if (problem) return <LoadProblem reason={problem} onRetry={reload} />;
  if (!value) return <Loading />;
  return (
    <>
      {referencedDrawingIds(value.blocks).length > 0 && (
        <p className="mb-3 text-xs text-fg-faint">
          Drawings are shown as they are now. Click one to see its own versions.
        </p>
      )}
      <DocumentReader blocks={value.blocks} showsEverything />
    </>
  );
}
