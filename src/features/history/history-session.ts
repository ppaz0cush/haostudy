import { create } from 'zustand';
import type { TextOwner } from '@/data';
import type { Id } from '@/domain';

/** What has a text, or a board that is a drawing. */
export type HistoryOwner = TextOwner | { collection: 'boards'; id: Id };

/** That whose history covers the app at the moment. */
export const useOpenHistory = create<{ owner: HistoryOwner | null }>()(() => ({ owner: null }));

export const openHistory = (owner: HistoryOwner): void => useOpenHistory.setState({ owner });
export const closeHistory = (): void => useOpenHistory.setState({ owner: null });
