import { ReactFlowProvider } from '@xyflow/react';
import { Compass } from 'lucide-react';
import { useMemo } from 'react';
import { useParams } from 'react-router';
import { useConcept, useQuestion } from '@/data';
import { HAS_QUESTIONS } from '@/shared/config/space';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { EmptyState } from '@/shared/ui/feedback';
import { conceptCenter, questionCenter } from './exploration-center';
import { ExplorationWorkspace } from './ExplorationWorkspace';

/** The id in the address belongs to a concept or a question. */
export function ExplorePage() {
  const { centerId = '' } = useParams();
  const concept = useConcept(centerId);
  const question = useQuestion(centerId);
  // The layout depends on its identity.
  const center = useMemo(
    () => (concept ? conceptCenter(concept) : question && questionCenter(question)),
    [concept, question],
  );
  useDocumentTitle(center && `Explore ${center.title}`);
  if (!center) {
    return (
      <EmptyState
        icon={Compass}
        title="What you explored no longer exists"
        description={
          HAS_QUESTIONS
            ? 'Choose a concept or a question and explore from there.'
            : 'Choose a concept and explore from there.'
        }
        className="flex-1"
      />
    );
  }
  return (
    <ReactFlowProvider key={center.id}>
      <ExplorationWorkspace center={center} />
    </ReactFlowProvider>
  );
}
