import { FileQuestion } from 'lucide-react';
import { useEffect } from 'react';
import {
  selectAdjacency,
  selectNodesByConcept,
  selectQuestionsByConcept,
  useConcept,
  useEntities,
} from '@/data';
import type { Id } from '@/domain';
import { TrashLink } from '@/features/history';
import type { PassageTarget } from '@/navigation';
import { EmptyState } from '@/shared/ui/feedback';
import { Tabs } from '@/shared/ui/Tabs';
import { showConceptTab, useConceptTab } from './concept-tab';
import { ConceptBoards } from './ConceptBoards';
import { ConceptDocument } from './ConceptDocument';
import { ConceptHeading } from './ConceptHeading';
import { ConceptProperties } from './ConceptProperties';
import { ConnectionList } from './ConnectionList';
import { RelatedQuestions } from './RelatedQuestions';

/** A concept in the side panel. */
export function ConceptPanel({
  conceptId,
  passage,
}: {
  conceptId: Id;
  /** Where to go in its document. */
  passage: PassageTarget | null;
}) {
  const concept = useConcept(conceptId);
  const { tab } = useConceptTab();
  const connections = useEntities(selectAdjacency).get(conceptId)?.length ?? 0;
  const questions = useEntities(selectQuestionsByConcept).get(conceptId)?.length ?? 0;
  const boards = useEntities(selectNodesByConcept).get(conceptId)?.length ?? 0;

  const { blockId, request } = passage ?? {};
  useEffect(() => {
    if (blockId !== undefined && request !== undefined) showConceptTab('document');
  }, [blockId, request]);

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
        onValueChange={showConceptTab}
        items={[
          { value: 'document', label: 'Document' },
          { value: 'connections', label: 'Connections', count: connections },
          { value: 'questions', label: 'Questions', count: questions },
          { value: 'boards', label: 'Boards', count: boards },
        ]}
        className="sticky -top-1 z-10 mb-3 bg-bg pt-1"
      />
      {tab === 'document' && (
        <ConceptDocument key={concept.id} concept={concept} passage={passage} />
      )}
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
