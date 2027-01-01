import type { Concept } from '@/domain';
import { PluggedPart } from '@/shared/ui/PluggedPart';
import { CONCEPT_SECTIONS } from './concept-sections';

/** Everything that the features have to say about a concept. */
export const ConceptSections = ({ concept }: { concept: Concept }) =>
  CONCEPT_SECTIONS.all().map(({ id, Content }) => (
    <PluggedPart key={id}>
      <Content concept={concept} />
    </PluggedPart>
  ));
