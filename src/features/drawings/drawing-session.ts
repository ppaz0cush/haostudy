import { create } from 'zustand';
import { createDrawing } from '@/data';
import { EMPTY_DRAWING, EMPTY_MINDMAP, readMindmap, writeMindmap, type Id } from '@/domain';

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

/** The drawing that is edited as a part of its page. */
const useDrawingOnPage = create<{ id: Id | null }>()(() => ({ id: null }));
export const noteDrawingOnPage = (id: Id | null): void => useDrawingOnPage.setState({ id });

/** What the user is drawing at the moment, wherever that is. */
export const currentDrawing = (): Id | null =>
  useOpenDrawing.getState().id ?? useDrawingOnPage.getState().id;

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

/** Whether a name is being written beside the canvas, such as that of a new layer. The canvas appears a moment later, and must not take what is typed. */
export const isNaming = (): boolean => document.activeElement?.matches('input, textarea') ?? false;

export const createEmptyDrawing = (): Id => createDrawing(EMPTY_DRAWING);

/** With this in the middle. An empty one says itself what to do first. */
export function createMindmap(words = ''): Id {
  const map = readMindmap(null);
  map.root.text = words.trim();
  return createDrawing({ ...EMPTY_MINDMAP, scene: writeMindmap(map), plainText: map.root.text });
}
