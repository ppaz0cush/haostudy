import { create } from 'zustand';
import { createDrawing } from '@/data';
import { EMPTY_DRAWING, EMPTY_MINDMAP, readMindmap, writeMindmap, type Id } from '@/domain';
import { leaveDrawing, showDrawing } from '@/navigation';
import { IS_NEW } from '@/shared/config/space';

interface OpenDrawing {
  id: Id | null;
  /** The concept on whose page it is, in Tech and Life. */
  pageOf: Id | null;
  /** Something is not part of the drawing yet, such as an image that was just pasted. It would be lost by closing now. */
  isBusy: boolean;
  /** The drawing closes as soon as that has arrived. */
  isClosing: boolean;
}

const NONE: OpenDrawing = { id: null, pageOf: null, isBusy: false, isClosing: false };
/** Nobody has to stay in a drawing because of an image that never arrives. */
export const LONGEST_WAIT = 10_000;

/** The drawing that is edited as a part of its page. */
const useDrawingOnPage = create<{ id: Id | null }>()(() => ({ id: null }));
export const noteDrawingOnPage = (id: Id | null): void => useDrawingOnPage.setState({ id });

/** What the user is drawing at the moment, wherever that is. */
export const currentDrawing = (): Id | null =>
  useOpenDrawing.getState().id ?? useDrawingOnPage.getState().id;

/** The drawing that covers the app at the moment. In Tech and Life, it is the one that the address names (`useAddressedDrawing`). */
export const useOpenDrawing = create<OpenDrawing>()(() => NONE);

export const showOnFullScreen = (id: Id | null, pageOf: Id | null = null): void =>
  useOpenDrawing.setState({ ...NONE, id, pageOf });

/** `pageOf` is the concept on whose page it is, if it is a page of Tech or Life. */
export function openDrawing(id: Id, pageOf: Id | null = null): void {
  if (IS_NEW) showDrawing(id, pageOf);
  else showOnFullScreen(id);
}

export function closeDrawing(): void {
  // Whoever is still waiting for something holds on to the address.
  if (IS_NEW) return leaveDrawing();
  const { id, isBusy, isClosing } = useOpenDrawing.getState();
  if (!isBusy) return showOnFullScreen(null);
  if (isClosing) return;
  useOpenDrawing.setState({ isClosing: true });
  setTimeout(() => {
    const now = useOpenDrawing.getState();
    if (now.isClosing && now.id === id) showOnFullScreen(null);
  }, LONGEST_WAIT);
}

export function noteBusy(isBusy: boolean): void {
  if (useOpenDrawing.getState().isBusy === isBusy) return;
  useOpenDrawing.setState({ isBusy });
  if (useOpenDrawing.getState().isClosing && !IS_NEW) closeDrawing();
}

/** Whether a name is being written beside the canvas, such as that of a new layer. The canvas appears a moment later, and must not take what is typed. */
export const isNaming = (): boolean => document.activeElement?.matches('input, textarea') ?? false;

export const createEmptyDrawing = (): Id => createDrawing(EMPTY_DRAWING);

/** With this in the middle. An empty one says itself what to do first. */
export function createMindmap(words = ''): Id {
  const map = readMindmap(null);
  map.root.text = words.trim();
  return createDrawing({ ...EMPTY_MINDMAP, scene: writeMindmap(map), plainText: map.root.text });
}
