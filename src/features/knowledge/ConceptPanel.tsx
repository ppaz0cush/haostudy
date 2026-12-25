import { FileQuestion } from 'lucide-react';
import {
  selectAdjacency,
  selectNodesByConcept,
  selectQuestionsByConcept,
  useConcept,
  useEntities,
} from '@/data';
import type { Id } from '@/domain';
import { TrashLink } from '@/features/history';
import { createPersistedStore } from '@/shared/lib/persisted-store';
import { EmptyState } from '@/shared/ui/feedback';
import { Tabs } from '@/shared/ui/Tabs';
import { ConceptBoards } from './ConceptBoards';
import { ConceptDocument } from './ConceptDocument';
import { ConceptHeading } from './ConceptHeading';
import { ConceptProperties } from './ConceptProperties';
import { ConnectionList } from './ConnectionList';
import { RelatedQuestions } from './RelatedQuestions';

type PanelTab = 'document' | 'connections' | 'questions' | 'boards';

/** Stepping through concepts keeps the chosen tab. */
const useConceptPanel = createPersistedStore<{ tab: PanelTab }>('concept-panel', {
  tab: 'document',
});

/** Chooses what the panel shows for the concept that is opened next. */
export const showConceptTab = (tab: PanelTab): void => useConceptPanel.setState({ tab });

/** A concept in the side panel. */
export function ConceptPanel({ conceptId }: { conceptId: Id }) {
  const concept = useConcept(conceptId);
  const { tab } = useConceptPanel();
  const connections = useEntities(selectAdjacency).get(conceptId)?.length ?? 0;
  const questions = useEntities(selectQuestionsByConcept).get(conceptId)?.length ?? 0;
  const boards = useEntities(selectNodesByConcept).get(conceptId)?.length ?? 0;

  if (!concept) return <MissingConcept />;
  return (
    <div className="px-5 pb-16">
      <ConceptHeading concept={concept} />
      <div className="mt-2.5 mb-3">
        <ConceptProperties concept={concept} />
      </div>
      <Tabs
        label="Concept details"
        value={tab}
        onValueChange={(next) => useConceptPanel.setState({ tab: next })}
        items={[
          { value: 'document', label: 'Document' },
          { value: 'connections', label: 'Connections', count: connections },
          { value: 'questions', label: 'Questions', count: questions },
          { value: 'boards', label: 'Boards', count: boards },
        ]}
        className="sticky -top-1 z-10 mb-3 bg-bg pt-1"
      />
      {tab === 'document' && <ConceptDocument key={concept.id} concept={concept} />}
      {tab === 'connections' && <ConnectionList conceptId={concept.id} />}
      {tab === 'questions' && <RelatedQuestions concept={concept} />}
      {tab === 'boards' && <ConceptBoards conceptId={concept.id} />}
    </div>
  );
}

export function MissingConcept() {
  return (
    <EmptyState
      icon={FileQuestion}
      title="This concept no longer exists"
      description="It was deleted, or the link belongs to different data."
      action={<TrashLink />}
    />
  );
}
