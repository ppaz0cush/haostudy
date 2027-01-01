import { useConcept } from '@/data';
import type { Id } from '@/domain';
import type { PassageTarget } from '@/navigation';
import { ConceptContent, NoConcept } from './ConceptPage';

/** A concept in the side panel, which the shell shows for `?peek=concept:<id>`. Package B builds it. */
export function ConceptPanel({
  conceptId,
  passage,
}: {
  conceptId: Id;
  passage: PassageTarget | null;
}) {
  const concept = useConcept(conceptId);
  if (!concept) return <NoConcept />;
  return (
    <div className="px-5 pb-10">
      <ConceptContent concept={concept} blockId={passage?.blockId} />
    </div>
  );
}
