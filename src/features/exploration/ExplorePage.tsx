import { ReactFlowProvider } from '@xyflow/react';
import { Compass } from 'lucide-react';
import { useParams } from 'react-router';
import { useConcept } from '@/data';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { EmptyState } from '@/shared/ui/feedback';
import { ExplorationWorkspace } from './ExplorationWorkspace';

export function ExplorePage() {
  const { conceptId = '' } = useParams();
  const concept = useConcept(conceptId);
  useDocumentTitle(concept && `Explore ${concept.title}`);
  if (!concept) {
    return (
      <EmptyState
        icon={Compass}
        title="This concept no longer exists"
        description="Choose another concept in Knowledge and explore from there."
        className="flex-1"
      />
    );
  }
  return (
    <ReactFlowProvider key={concept.id}>
      <ExplorationWorkspace concept={concept} />
    </ReactFlowProvider>
  );
}
