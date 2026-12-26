import { create } from 'zustand';
import { createDrawing } from '@/data';
import type { Id } from '@/domain';
import { EMPTY_DRAWING } from './engines';

interface OpenDrawing {
  id: Id | null;
  /** Something is not part of the drawing yet, such as an image that was just pasted. It would be lost by closing now. */
  isBusy: boolean;
  /** The drawing closes as soon as that has arrived. */
  isClosing: boolean;
}

const NONE: OpenDrawing = { id: null, isBusy: false, isClosing: false };
/** Nobody has to stay in a drawing because of an image that never arrives. */
const LONGEST_WAIT = 10_000;

/** The drawing that covers the app at the moment. */
export const useOpenDrawing = create<OpenDrawing>()(() => NONE);

export const openDrawing = (id: Id): void => useOpenDrawing.setState({ ...NONE, id });

export function closeDrawing(): void {
  const { id, isBusy, isClosing } = useOpenDrawing.getState();
  if (!isBusy) return useOpenDrawing.setState(NONE);
  if (isClosing) return;
  useOpenDrawing.setState({ isClosing: true });
  setTimeout(() => {
    const now = useOpenDrawing.getState();
    if (now.isClosing && now.id === id) useOpenDrawing.setState(NONE);
  }, LONGEST_WAIT);
}

export function noteBusy(isBusy: boolean): void {
  if (useOpenDrawing.getState().isBusy === isBusy) return;
  useOpenDrawing.setState({ isBusy });
  if (useOpenDrawing.getState().isClosing) closeDrawing();
}

export const createEmptyDrawing = (): Id => createDrawing(EMPTY_DRAWING);
