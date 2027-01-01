import { create } from 'zustand';
import type { Id } from '@/domain';
import { leaveDrawing, showDrawing } from '@/navigation';

interface OpenDrawing {
  id: Id | null;
  /** The concept on whose page it is. */
  pageOf: Id | null;
  /** Something is not part of the drawing yet, such as an image that was just pasted. It would be lost by closing now. */
  isBusy: boolean;
  /** The drawing closes as soon as that has arrived. */
  isClosing: boolean;
}

const NONE: OpenDrawing = { id: null, pageOf: null, isBusy: false, isClosing: false };

/** The drawing that covers the app at the moment: the one that the address names (`useAddressedDrawing`). */
export const useOpenDrawing = create<OpenDrawing>()(() => NONE);

export const showOnFullScreen = (id: Id | null, pageOf: Id | null): void =>
  useOpenDrawing.setState({ ...NONE, id, pageOf });

/** `pageOf` is the concept on whose page it is. */
export const openDrawing = (id: Id, pageOf: Id | null = null): void => showDrawing(id, pageOf);

/** Who is still waiting for something holds on to the address. */
export const closeDrawing = (): void => leaveDrawing();

export function noteBusy(isBusy: boolean): void {
  if (useOpenDrawing.getState().isBusy !== isBusy) useOpenDrawing.setState({ isBusy });
}
