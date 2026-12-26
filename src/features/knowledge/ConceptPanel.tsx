import { FileQuestion } from 'lucide-react';
import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useConcept, useEntities } from '@/data';
import type { Id } from '@/domain';
import { MentionList, useMentions } from '@/features/documents';
import { TrashLink } from '@/features/history';
import type { PassageTarget } from '@/navigation';
import { EmptyState } from '@/shared/ui/feedback';
import { Tabs } from '@/shared/ui/Tabs';
import { CONCEPT_SECTIONS } from './concept-sections';
import { showConceptTab, useConceptTab } from './concept-tab';
import { ConceptDocument } from './ConceptDocument';
import { ConceptHeading } from './ConceptHeading';
import { ConceptProperties } from './ConceptProperties';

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
  const { tab: wanted } = useConceptTab();
  const found = useMentions(conceptId);
  // Most concepts have no such tab. Until that is known, it stays for somebody who steps through concepts with it.
  const isMentioned = found.mentions
    ? found.mentions.length > 0
    : wanted === 'mentions' || found.problem !== undefined;
  const tab = wanted === 'mentions' && !isMentioned ? 'document' : wanted;
  const section = CONCEPT_SECTIONS.find((candidate) => candidate.tab === tab);
  const counts = useEntities(
    useShallow((state) =>
      CONCEPT_SECTIONS.map(
        ({ itemsByConcept }) => itemsByConcept(state).get(conceptId)?.length ?? 0,
      ),
    ),
  );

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
          ...CONCEPT_SECTIONS.map(({ tab: value, title }, index) => ({
            value,
            label: title,
            count: counts[index]!,
          })),
          ...(isMentioned
            ? [{ value: 'mentions' as const, label: 'Mentioned in', count: found.mentions?.length }]
            : []),
        ]}
        className="sticky -top-1 z-10 mb-3 bg-bg pt-1"
      />
      {section ? (
        <section.Content concept={concept} />
      ) : tab === 'mentions' ? (
        <MentionList {...found} />
      ) : (
        <ConceptDocument key={concept.id} concept={concept} passage={passage} />
      )}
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
