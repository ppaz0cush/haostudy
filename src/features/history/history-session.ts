import { create } from 'zustand';
import type { Id } from '@/domain';

/** The concept whose history covers the app at the moment. */
export const useOpenHistory = create<{ conceptId: Id | null }>()(() => ({ conceptId: null }));

export const openHistory = (conceptId: Id): void => useOpenHistory.setState({ conceptId });
export const closeHistory = (): void => useOpenHistory.setState({ conceptId: null });
