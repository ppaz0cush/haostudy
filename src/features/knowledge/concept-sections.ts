import type { ComponentType } from 'react';
import {
  selectAdjacency,
  selectNodesByConcept,
  selectQuestionsByConcept,
  type EntityState,
} from '@/data';
import type { Concept, Id } from '@/domain';
import { HAS_QUESTIONS, IS_WIKI } from '@/shared/config/space';
import type { ConceptTab } from './concept-tab';
import { ConceptBoards } from './ConceptBoards';
import { ConnectionList } from './ConnectionList';
import { RelatedQuestions } from './RelatedQuestions';

interface ConceptSection {
  tab: ConceptTab;
  title: string;
  /** For the number on the tab. */
  itemsByConcept: (state: EntityState) => ReadonlyMap<Id, readonly unknown[]>;
  Content: ComponentType<{ concept: Concept }>;
}

const SECTIONS: readonly ConceptSection[] = [
  {
    tab: 'connections',
    title: 'Connections',
    itemsByConcept: selectAdjacency,
    Content: ConnectionList,
  },
  {
    tab: 'questions',
    title: 'Questions',
    itemsByConcept: selectQuestionsByConcept,
    Content: RelatedQuestions,
  },
  {
    tab: 'boards',
    title: 'Boards',
    itemsByConcept: selectNodesByConcept,
    Content: ConceptBoards,
  },
];

/** What belongs to a concept besides its document. The page shows one below the other, the side panel has tabs. */
export const CONCEPT_SECTIONS = SECTIONS.filter(
  ({ tab }) => !IS_WIKI && (HAS_QUESTIONS || tab !== 'questions'),
);
