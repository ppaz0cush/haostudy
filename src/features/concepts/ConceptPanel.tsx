import { useConcept } from '@/data';
import type { Id } from '@/domain';
import { usePeek, type PassageTarget } from '@/navigation';
import { ConceptHeading } from './ConceptHeading';
import { ConceptMenuButton } from './ConceptMenuButton';
import { ConceptSections } from './ConceptSections';
import { ConceptText } from './ConceptText';
import { NoConcept } from './NoConcept';
import { SharedButton } from './sharing';

/** A concept in the side panel, which the shell shows for `?peek=concept:<id>`. */
export function ConceptPanel({
  conceptId,
  passage,
}: {
  conceptId: Id;
  passage: PassageTarget | null;
}) {
  const concept = useConcept(conceptId);
  const { close } = usePeek();
  if (!concept) return <NoConcept />;
  return (
    <div className="px-5 pb-16">
      <ConceptHeading
        concept={concept}
        actions={
          <>
            <SharedButton concept={concept} />
            <ConceptMenuButton concept={concept} onDeleted={close} />
          </>
        }
      />
      <div className="mt-4">
        <ConceptText key={concept.id} concept={concept} passage={passage} />
      </div>
      <ConceptSections concept={concept} />
    </div>
  );
}
