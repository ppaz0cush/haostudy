import { useEffect } from 'react';
import { create } from 'zustand';
import { documentToPlainText, nowIso, type DocBlock, type Id, type RichDocument } from '@/domain';
import { isSame } from './merge';
import { getGateway, persistence } from './persistence';

export type DocumentEntry =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      document: RichDocument;
      /** Changes when the content was replaced from outside, e.g. by another tab. */
      externalRevision: number;
    };

const CACHE_LIMIT = 150;
const LOADING: DocumentEntry = { status: 'loading' };
const MISSING: DocumentEntry = { status: 'missing' };

const useDocumentCache = create<{ entries: ReadonlyMap<Id, DocumentEntry> }>()(() => ({
  entries: new Map(),
}));

/** Stores an entry as the most recently used one and drops the least recently used. */
function setEntry(id: Id, entry: DocumentEntry): void {
  const entries = new Map(useDocumentCache.getState().entries);
  entries.delete(id);
  entries.set(id, entry);
  for (const [oldId, old] of entries) {
    if (entries.size <= CACHE_LIMIT) break;
    if (old.status !== 'loading' && !persistence.get('documents', oldId)) entries.delete(oldId);
  }
  useDocumentCache.setState({ entries });
}

/** Loads a document into the cache unless it is there. Also useful to prefetch. */
export async function loadDocument(id: Id): Promise<void> {
  const existing = useDocumentCache.getState().entries.get(id);
  if (existing && existing.status !== 'error') return;
  // A change that waits to be saved, e.g. one recovered after a crash, is newer than storage.
  const unsaved = persistence.get('documents', id)?.value as RichDocument | null | undefined;
  if (unsaved) return setEntry(id, { status: 'ready', document: unsaved, externalRevision: 0 });
  setEntry(id, LOADING);
  try {
    const document = await getGateway().getDocument(id);
    // An edit or another tab may have provided the content while it was loading.
    if (useDocumentCache.getState().entries.get(id) !== LOADING) return;
    setEntry(
      id,
      document ? { status: 'ready', document, externalRevision: 0 } : { status: 'missing' },
    );
  } catch (error) {
    setEntry(id, {
      status: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Without an id there is nothing to load, and the document is reported as missing. */
export function useDocument(id: Id | null): DocumentEntry {
  const entry = useDocumentCache((state) => (id ? state.entries.get(id) : MISSING));
  const isCached = entry !== undefined;
  useEffect(() => {
    if (id && !isCached) void loadDocument(id);
  }, [id, isCached]);
  return entry ?? LOADING;
}

export const retryDocument = (id: Id): void => void loadDocument(id);

/** Updates the content at once and queues it for saving. */
export function saveDocument(id: Id, blocks: DocBlock[]): void {
  const existing = useDocumentCache.getState().entries.get(id);
  const base = existing?.status === 'ready' ? existing.document : undefined;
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
  setEntry(id, {
    status: 'ready',
    document,
    externalRevision: existing?.status === 'ready' ? existing.externalRevision : 0,
  });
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

/** Replaces cached content with a newer version that this tab did not write. */
export function receiveDocument(id: Id, document: RichDocument | null): void {
  const existing = useDocumentCache.getState().entries.get(id);
  if (!existing) return;
  setEntry(
    id,
    document
      ? {
          status: 'ready',
          document,
          externalRevision: existing.status === 'ready' ? existing.externalRevision + 1 : 0,
        }
      : { status: 'missing' },
  );
}

export const getCachedDocument = (id: Id): RichDocument | undefined => {
  const entry = useDocumentCache.getState().entries.get(id);
  return entry?.status === 'ready' ? entry.document : undefined;
};
