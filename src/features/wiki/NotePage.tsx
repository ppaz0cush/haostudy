import { StickyNote } from 'lucide-react';
import { Navigate, useParams } from 'react-router';
import { useWiki } from '@/data';
import { routes } from '@/navigation';
import { EmptyState } from '@/shared/ui/feedback';

/** The address of the note of a box. It is shown in its article, beside its diagram. */
export function NotePage() {
  const { noteId = '' } = useParams();
  const { boxNotes, diagrams } = useWiki();
  const diagram = diagrams.get(boxNotes.get(noteId)?.diagramId ?? '');
  if (!diagram) {
    return (
      <EmptyState
        icon={StickyNote}
        title="This note no longer exists"
        description="It was deleted together with its diagram."
        className="flex-1"
      />
    );
  }
  return (
    <Navigate replace to={routes.article(diagram.ownerId, { diagramId: diagram.id, noteId })} />
  );
}
