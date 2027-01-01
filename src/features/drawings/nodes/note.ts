import { onOneLine } from '@/domain';
import { openNote, type NoteRequest } from '@/features/notes';

/** Opens the note of something drawn. `onMakeConcept` only for what is only text until now. */
export const showNoteOn = (
  name: string,
  { value = '', ...request }: Omit<NoteRequest, 'label' | 'value'> & { value: string | undefined },
): (() => void) =>
  openNote({ ...request, value, label: `Note on ${onOneLine(name).slice(0, 80) || 'this'}` });
