import {
  documentIdFor,
  documentToPlainText,
  isSame,
  losesDiagrams,
  mergeBlocks,
  nowIso,
  type DocBlock,
  type Id,
  type RichDocument,
} from '@/domain';
import { createContentCache, type ContentEntry } from './content-cache';
import { persistence } from './persistence';

const cache = createContentCache('documents');

export const loadDocument = cache.load;
export const useDocument: (id: Id | null) => ContentEntry<RichDocument> = cache.use;
export const receiveDocument = cache.receive;
export const isDocumentKnown = cache.isKnown;
export const getCachedDocument = cache.get;
export const retryDocument = (id: Id): void => void cache.load(id);

/**
 * Updates the content at once and queues it for saving. `basedOn` is the content that the writer
 * started from: when the document contains something else by now, e.g. from another editor in this
 * tab, both changes are combined, so that saving never deletes what somebody else wrote.
 */
export function saveDocument(id: Id, blocks: DocBlock[], basedOn?: readonly DocBlock[]): void {
  save(id, blocks, basedOn);
}

/** Exchanges the whole text. What it was before becomes a version, even if somebody has just written it. */
export function replaceDocument(id: Id, blocks: DocBlock[]): void {
  save(id, blocks, undefined, true);
}

function save(
  id: Id,
  blocks: DocBlock[],
  basedOn?: readonly DocBlock[],
  keepsVersion?: boolean,
): void {
  // What a closed tab has left may wait to be saved without being shown, if its concept does not know of it.
  const unsaved = persistence.get('documents', id)?.value as RichDocument | null | undefined;
  const base = cache.get(id) ?? unsaved ?? undefined;
  const content =
    base && basedOn && !isSame(base.blocks, basedOn)
      ? mergeBlocks(basedOn, blocks, base.blocks)
      : blocks;
  // Editors also report changes they were given from outside. Saving those would never end.
  if (base && isSame(base.blocks, content)) return;
  const now = nowIso();
  const document: RichDocument = {
    id,
    format: 'blocks',
    formatVersion: 1,
    blocks: content,
    plainText: documentToPlainText(content),
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
  cache.put(id, document);
  const isLosing = base !== undefined && losesDiagrams(base.blocks, content);
  persistence.enqueue([
    // Undefined, and not false: what was typed since is put together with this, and must not take the mark away.
    {
      table: 'documents',
      id,
      value: document,
      base,
      keepsVersion: keepsVersion || isLosing || undefined,
    },
  ]);
}

/**
 * Creates the document of a concept or question; the caller stores the returned id there.
 */
export function createDocument(ownerId: Id, blocks: DocBlock[], basedOn?: readonly DocBlock[]): Id {
  const id = documentIdFor(ownerId);
  saveDocument(id, blocks, basedOn);
  return id;
}
