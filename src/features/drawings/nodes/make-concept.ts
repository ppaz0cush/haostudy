import { createNewConcept, saveDocument } from '@/data';
import {
  documentIdFor,
  documentToPlainText,
  noteToBlocks,
  type MakeConcept,
  type RichDocument,
} from '@/domain';
import { routes } from '@/navigation';

// Package F3 writes this rule for all places that need it (src/domain/operations/make-concept.ts). Then this function goes, and that one takes its place.
export const makeConcept: MakeConcept = (tx, { text, note, pageOf }) => {
  const topicIds = tx.get('concepts', pageOf)?.topicIds ?? [];
  const concept = createNewConcept(tx, { title: text, topicIds });
  const link = routes.concept(concept.id);
  if (!note.trim()) return { concept, link, document: null };
  const id = documentIdFor(concept.id);
  const blocks = noteToBlocks(note);
  tx.update('concepts', concept.id, { documentId: id });
  const { createdAt, updatedAt } = concept;
  const document: RichDocument = {
    ...{ id, format: 'blocks', formatVersion: 1 },
    ...{ blocks, plainText: documentToPlainText(blocks), createdAt, updatedAt },
  };
  return { concept, link, document };
};

/** The pages that concepts begin with, right after the step that has made them. */
export function storePages(pages: readonly (RichDocument | null)[]): void {
  for (const page of pages) if (page) saveDocument(page.id, [...page.blocks]);
}
