import { create } from 'zustand';
import { handOverInput } from '@/shared/lib/waiting-input';
import type { PopupAnchor } from '@/shared/ui/menu-types';
import { placeOfNote, type NotePlace } from './note-place';

export interface NoteRequest {
  /**
   * What it is a note on. It opens beside it. A rectangle on the screen, where that is no element, as on the canvas of Excalidraw. A function, where the elements can be
   * others at any time, as in an editor.
   */
  anchor: PopupAnchor | DOMRect | (() => readonly Element[]);
  /** As it is stored: Markdown with the few things that a note can have (`src/domain/notes`). Empty when there is none yet. */
  value: string;
  /** What screen readers call it, such as “Note on Redis”. */
  label: string;
  /** It can only be read, as in an earlier version of a page. */
  readOnly?: boolean;
  /** Opens it at once with the cursor in it, as after “Add note” or a click on ●. Otherwise it is only shown, and a click into it edits it. */
  isWriting?: boolean;
  /**
   * The whole note as it is now, while it is written, at the latest when it closes, and only if it is different. Empty: it was deleted. The message about that offers to take it
   * back, so this can be called once more afterwards.
   */
  onChange?: (value: string) => void;
  /** Offers “Make it a concept”, and gets the note as it is now. `onChange` is not called any more then, and the note closes. */
  onMakeConcept?: (value: string) => void;
  /** After it has closed, however that was. */
  onClose?: () => void;
}

export interface OpenNote extends Omit<NoteRequest, 'anchor'> {
  place: NotePlace;
  isWriting: boolean;
  /** It fades away, and nothing can be done with it any more. */
  isLeaving: boolean;
  key: number;
}

export const useOpenNote = create<{ open: OpenNote | null }>()(() => ({ open: null }));

/** How long the mouse has to rest on something. From one note to the next one it is less, but still long enough to cross others on the way. */
const OPENING = 260;
const SWITCHING = 160;
const FADING = 120;

let nextKey = 0;
let waitingKey = 0;
let stopWaiting = () => {};

/**
 * Shows a note, whatever it is on. Call it as soon as the mouse or the focus is there: it appears after a short moment, and not at all when the mouse only comes along. There is
 * one at a time, and hovering never takes one away in which somebody is writing. It closes by itself: when the mouse has left both the note and its anchor, as long as nobody
 * has clicked into it, and otherwise with Escape or a click elsewhere. Whoever opens it only has to store what `onChange` says. Returns a function that closes it, for when what
 * it is on disappears: then `onChange` has been called with everything that was written.
 */
export function openNote({ anchor, isWriting = false, ...note }: NoteRequest): () => void {
  const place = placeOfNote(anchor);
  const present = presentNote();
  stopWaiting();
  const key = ++nextKey;
  const close = () => {
    if (waitingKey === key) stopWaiting();
    if (presentNote()?.key !== key) return;
    handOverInput();
    closeNote(key);
  };
  const show = () => {
    const last = presentNote();
    last?.onClose?.();
    useOpenNote.setState({
      open: {
        ...note,
        place,
        isWriting: isWriting && !note.readOnly,
        isLeaving: false,
        key,
      },
    });
  };
  if (isWriting) show();
  else if (!present || (!present.isWriting && !present.place.isSame(place))) {
    waitFor(place, present ? SWITCHING : OPENING, show);
    waitingKey = key;
  }
  return close;
}

const presentNote = (): OpenNote | null => {
  const { open } = useOpenNote.getState();
  return open?.isLeaving ? null : open;
};

/** Calls `show` if the mouse is still there by then. With the keyboard, nothing moves. */
function waitFor(place: NotePlace, delay: number, show: () => void): void {
  const move = (event: PointerEvent) => !place.isAt(event) && !place.hasFocus() && stopWaiting();
  const stop = () => stopWaiting();
  const timer = setTimeout(() => {
    stopWaiting();
    show();
  }, delay);
  stopWaiting = () => {
    clearTimeout(timer);
    window.removeEventListener('pointermove', move, true);
    for (const type of ['pointerdown', 'keydown', 'wheel'])
      window.removeEventListener(type, stop, true);
    stopWaiting = () => {};
  };
  window.addEventListener('pointermove', move, true);
  // Whoever clicks or writes there does something else.
  for (const type of ['pointerdown', 'keydown', 'wheel'])
    window.addEventListener(type, stop, true);
}

/** From now on, it stays open until the user closes it. */
export const beginWriting = (key: number): void =>
  useOpenNote.setState(({ open }) => ({
    open: open?.key === key && !open.readOnly ? { ...open, isWriting: true } : open,
  }));

/** Closes this note, but not another one that was opened meanwhile. */
export function closeNote(key: number): void {
  const open = presentNote();
  if (open?.key !== key) return;
  useOpenNote.setState({ open: { ...open, isLeaving: true } });
  setTimeout(
    () => useOpenNote.setState((state) => (state.open?.key === key ? { open: null } : state)),
    FADING,
  );
  open.onClose?.();
}
