import type { ComponentType } from 'react';
import type { Concept, Space } from '@/domain';
import { createRegistry } from '@/shared/lib/registry';

/** Something that belongs to a concept besides its text and its fields, such as its lines or its results. It is below the text, on the page and in the side panel. */
export interface ConceptSection {
  id: string;
  /** With its heading, which can be folded (`FoldingSection` in `shared/ui`). Nothing at all when there is nothing to say, because nobody would miss it. An error in it stays in it. */
  Content: ComponentType<{ concept: Concept }>;
  /** In Tech and Life, if nothing is said. */
  spaces?: readonly Space[];
}

/** For the page of a concept and its panel (`ConceptSections.tsx`). `src/app/plugged-in.ts` fills it. */
export const CONCEPT_SECTIONS = createRegistry<ConceptSection>();
