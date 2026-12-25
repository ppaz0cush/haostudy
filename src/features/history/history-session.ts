import { create } from 'zustand';
import type { TextOwner } from '@/data';

/** The concept or question whose history covers the app at the moment. */
export const useOpenHistory = create<{ owner: TextOwner | null }>()(() => ({ owner: null }));

export const openHistory = (owner: TextOwner): void => useOpenHistory.setState({ owner });
export const closeHistory = (): void => useOpenHistory.setState({ owner: null });
