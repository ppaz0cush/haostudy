import { onOneLine } from '@/domain';
import { openNote, type NoteRequest } from '@/features/notes/reader';

let closeLast = () => {};

/** Opens the note of something drawn. `onPoint` only for a node: an arrow leads to no concept. */
export function showNoteOn(
  name: string,
  { value = '', ...request }: Omit<NoteRequest, 'label' | 'value'> & { value: string | undefined },
): () => void {
  const label = `Note on ${onOneLine(name).slice(0, 80) || 'this'}`;
  closeLast = openNote({ ...request, value, label });
  return closeLast;
}

/** Before the canvas goes away that has to store it. Does nothing when none is open. */
export const finishNote = (): void => closeLast();
