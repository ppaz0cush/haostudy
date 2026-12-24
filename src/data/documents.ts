import { documentToPlainText, nowIso, type DocBlock, type Id, type RichDocument } from '@/domain';
import { createContentCache, type ContentEntry } from './content-cache';
import { isSame } from './merge';
import { persistence } from './persistence';

const cache = createContentCache('documents');

export const loadDocument = cache.load;
export const useDocument: (id: Id | null) => ContentEntry<RichDocument> = cache.use;
export const receiveDocument = cache.receive;
export const getCachedDocument = cache.get;
export const retryDocument = (id: Id): void => void cache.load(id);

/** Updates the content at once and queues it for saving. */
export function saveDocument(id: Id, blocks: DocBlock[]): void {
  const base = cache.get(id);
  // Editors also report changes they were given from outside. Saving those would never end.
  if (base && isSame(base.blocks, blocks)) return;
  const now = nowIso();
  const document: RichDocument = {
    id,
    format: 'blocks',
    formatVersion: 1,
    blocks,
    plainText: documentToPlainText(blocks),
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
  cache.put(id, document);
  persistence.enqueue([{ table: 'documents', id, value: document, base }]);
}

/**
 * Creates the document of a concept or question; the caller stores the returned id there. The id
 * follows from the owner, so two tabs that start writing at the same time share one document.
 */
export function createDocument(ownerId: Id, blocks: DocBlock[]): Id {
  const id = `doc_${ownerId}`;
  saveDocument(id, blocks);
  return id;
}
