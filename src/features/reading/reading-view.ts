import type { Id } from '@/domain';
import { createPersistedStore, z } from '@/shared/lib/persisted-store';

/** In percent of the page. */
export const DIVIDER = { min: 20, max: 56, initial: 33 };

export const useReader = createPersistedStore<{
  left: 'outline' | 'notes';
  divider: number;
  foldedSections: readonly Id[];
  /** In every text: only the headings and the chosen section, nothing around them. */
  onlySection: boolean;
  /** In every text, with its headings together. */
  isEditing: boolean;
}>('reader', {
  left: z.enum(['outline', 'notes']).catch('notes'),
  divider: z.number().min(DIVIDER.min).max(DIVIDER.max).catch(DIVIDER.initial),
  foldedSections: z.array(z.string()).catch([]),
  onlySection: z.boolean().catch(false),
  isEditing: z.boolean().catch(true),
});

export const toggleOnlySection = (): void =>
  useReader.setState(({ onlySection }) => ({ onlySection: !onlySection }));

export const setEditing = (isEditing: boolean): void => useReader.setState({ isEditing });

export const useIsEditing = (): boolean => useReader((state) => state.isEditing);
