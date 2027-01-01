import { Suspense } from 'react';
import type { Concept } from '@/domain';
import { PluggedPart } from '@/shared/ui/PluggedPart';
import { CONCEPT_SECTIONS } from './concept-sections';

/** Everything that the features have to say about a concept, below its text. */
export const ConceptSections = ({ concept }: { concept: Concept }) => (
  <div className="mt-8 flex flex-col gap-3 border-t border-line pt-4">
    {CONCEPT_SECTIONS.all().map(({ id, Content }) => (
      <PluggedPart key={id}>
        <Suspense>
          <Content concept={concept} />
        </Suspense>
      </PluggedPart>
    ))}
  </div>
);
