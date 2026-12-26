import { createPersistedStore, z } from '@/shared/lib/persisted-store';

const TABS = ['document', 'connections', 'questions', 'boards', 'mentions'] as const;
export type ConceptTab = (typeof TABS)[number];

/** What the side panel shows of a concept. Stepping through concepts keeps it. */
export const useConceptTab = createPersistedStore<{ tab: ConceptTab }>('concept-panel', {
  tab: z.enum(TABS).catch('document'),
});

/** Chooses what the panel shows for the concept that is opened next. */
export const showConceptTab = (tab: ConceptTab): void => useConceptTab.setState({ tab });
