import { Network } from 'lucide-react';
import { useParams } from 'react-router';
import { useConcept } from '@/data';
import { onOneLine, type Concept } from '@/domain';
import { BackButton, routes, usePageDrawing, usePagePassage } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/feedback';
import { PageHeader } from '@/shared/ui/PageHeader';
import { ConceptSections } from './ConceptSections';

/** `/concepts/<id>`, with a passage (`#<block>`) or a drawing on the full screen (`?drawing=<id>`). Package B builds it. */
export function ConceptPage() {
  const { conceptId } = useParams();
  const concept = useConcept(conceptId);
  useDocumentTitle(concept && onOneLine(concept.title));
  const passage = usePagePassage();
  const { drawingId, close } = usePageDrawing();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title={<BackButton fallback={routes.start} />} />
      <div className="mx-auto w-full max-w-(--doc-width) min-w-0 flex-1 overflow-y-auto px-6 pb-20">
        {concept ? <ConceptContent concept={concept} blockId={passage?.blockId} /> : <NoConcept />}
        {concept && drawingId && (
          <EmptyState
            icon={Network}
            title={`The drawing ${drawingId} opens here`}
            action={<Button onClick={close}>Done</Button>}
          />
        )}
      </div>
    </div>
  );
}

export const NoConcept = () => (
  <EmptyState
    title="This concept does not exist"
    description="It may have been deleted. Then it is in the trash."
  />
);

/** The same on the page and in the panel. */
export const ConceptContent = ({
  concept,
  blockId,
}: {
  concept: Concept;
  blockId: string | undefined;
}) => (
  <>
    <h1 className="text-2xl font-semibold whitespace-pre-line">{concept.title}</h1>
    <p className="mt-2 text-fg-faint">
      {blockId ? `Its page comes here, at ${blockId}.` : 'Its page comes here.'}
    </p>
    <ConceptSections concept={concept} />
  </>
);
