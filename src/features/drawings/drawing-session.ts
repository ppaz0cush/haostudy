import { create } from 'zustand';
import { createDrawing } from '@/data';
import type { Id } from '@/domain';
import { EMPTY_DRAWING } from './engines';

/** The drawing that covers the app at the moment. */
export const useOpenDrawing = create<{ id: Id | null }>()(() => ({ id: null }));

export const openDrawing = (id: Id): void => useOpenDrawing.setState({ id });
export const closeDrawing = (): void => useOpenDrawing.setState({ id: null });

export const createEmptyDrawing = (): Id => createDrawing(EMPTY_DRAWING);
