import { ReactFlowProvider } from '@xyflow/react';
import { Compass } from 'lucide-react';
import { useParams } from 'react-router';
import { useConcept } from '@/data';
import { nameOf } from '@/features/concepts';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { EmptyState } from '@/shared/ui/feedback';
import { Exploration } from './Exploration';

export function ExplorePage() {
  const { centerId = '' } = useParams();
  const concept = useConcept(centerId);
  useDocumentTitle(concept && `Explore ${nameOf(concept)}`);
  if (!concept) {
    return (
      <EmptyState
        icon={Compass}
        title="What you explored no longer exists"
        description="The menu of every concept has “Explore”."
        className="flex-1"
      />
    );
  }
  return (
    <ReactFlowProvider key={concept.id}>
      <Exploration center={concept} />
    </ReactFlowProvider>
  );
}
