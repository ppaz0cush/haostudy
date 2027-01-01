import { saveDocument } from '@/data';
import type { RichDocument } from '@/domain';

/** The pages that concepts begin with, right after the step that has made them (`makeConcept`). */
export function storePages(pages: readonly (RichDocument | null)[]): void {
  for (const page of pages) if (page) saveDocument(page.id, [...page.blocks]);
}
