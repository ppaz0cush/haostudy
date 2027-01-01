import { create } from 'zustand';
import { placeOf, type PopupAnchor } from '@/shared/ui/menu-types';

export interface NoteRequest {
  /** What it is a note on. It opens beside it. */
  anchor: PopupAnchor;
  /** As it is stored: Markdown with the few things that a note can have. Empty when there is none yet. */
  value: string;
  /** What screen readers call it, such as “Note on Redis”. */
  label: string;
  /** It can only be read, as in an earlier version of a page. */
  readOnly?: boolean;
  /** Opens it with the cursor in it, as after “Add a note”. Otherwise it is only shown, and a click into it edits it. */
  isWriting?: boolean;
  /** The whole note as it is now, at the latest when it closes, and only if it is different. Empty: it was deleted. */
  onChange?: (value: string) => void;
  /** Offers “Make it a concept”, and gets the note as it is now. `onChange` is not called any more then, and the note closes. */
  onMakeConcept?: (value: string) => void;
}

interface OpenNote extends Omit<NoteRequest, 'anchor'> {
  place: ReturnType<typeof placeOf>;
  key: number;
}

export const useOpenNote = create<{ open: OpenNote | null }>()(() => ({ open: null }));

let nextKey = 0;

/**
 * Shows a note, whatever it is on. There is one at a time, and another one takes its place. It closes by itself: when the mouse has left both the note and its anchor, as
 * long as nobody has clicked into it, and otherwise with Escape or a click elsewhere. Whoever opens it only has to store what `onChange` says.
 */
export const openNote = ({ anchor, ...note }: NoteRequest): void =>
  useOpenNote.setState({ open: { ...note, place: placeOf(anchor), key: ++nextKey } });

/** Closes this note, but not another one that was opened meanwhile. */
export const closeNote = (key: number): void =>
  useOpenNote.setState(({ open }) => ({ open: open?.key === key ? null : open }));
