import { transact, undoHandle } from '@/data';
import { makeConcept, onOneLine, withLinkAt, type Id, type NotePlace } from '@/domain';
import { toast } from '@/shared/ui/toast';

/** “Make it a concept” for words with a note. The concept, its page and the link are one step: either all of it is there, or nothing. */
export function makeConceptOf(
  { ownerId, documentId }: { ownerId: Id; documentId: Id },
  place: Required<NotePlace>,
  note: string,
): void {
  const { text } = place.words;
  transact({ label: 'Make a concept' }, (tx, contents) => {
    const { link, document } = makeConcept(tx, { text, note, pageOf: ownerId });
    contents.write(documentId, (blocks) => withLinkAt(blocks, place, link));
    if (document) contents.addText(document);
  });
  toast({
    title: `Made a concept of “${onOneLine(text).slice(0, 60)}”`,
    action: { label: 'Undo', onClick: undoHandle() },
  });
}
