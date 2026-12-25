import { createPersistedStore } from '@/shared/lib/persisted-store';

type ConceptTab = 'document' | 'connections' | 'questions' | 'boards';

/** What the side panel shows of a concept. Stepping through concepts keeps it. */
export const useConceptTab = createPersistedStore<{ tab: ConceptTab }>('concept-panel', {
  tab: 'document',
});

/** Chooses what the panel shows for the concept that is opened next. */
export const showConceptTab = (tab: ConceptTab): void => useConceptTab.setState({ tab });
