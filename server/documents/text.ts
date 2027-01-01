import {
  attachmentIdFromUrl,
  createId,
  documentIdFor,
  documentToPlainText,
  DRAWING_BLOCK,
  markdownToBlocks,
  nowIso,
  updateConcepts,
  type DocBlock,
  type Id,
  type TextCollection,
} from '@/domain';
import { ApiError } from '../http/errors';
import { withIds, type Selection } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';
import { acceptBlocks } from './blocks';
import type { NewText, SentBlock } from './schema';
import { drawingsFor } from './target';

/** New for every text, because the blocks of a document that two people extend must not get the same ids. */
export const newIdPrefix = (): string => `${createId('blk')}-`;

/** Blocks for a text that does not replace anything. */
export const toBlocks = ({ markdown, blocks = [] }: NewText): DocBlock[] =>
  markdown === undefined ? acceptBlocks(blocks) : markdownToBlocks(markdown, newIdPrefix());

interface References {
  fileIds: Id[];
  drawingIds: Id[];
}

export function referencesIn(blocks: readonly SentBlock[]): References {
  const all: References = { fileIds: [], drawingIds: [] };
  const visit = ({ type, props, children = [] }: SentBlock) => {
    const fileId = attachmentIdFromUrl(String(props?.url ?? ''));
    if (fileId) all.fileIds.push(fileId);
    if (type === DRAWING_BLOCK) all.drawingIds.push(String(props?.['drawingId'] ?? ''));
    children.forEach(visit);
  };
  blocks.forEach(visit);
  return all;
}

/** What `writeText` needs to know about the files and drawings that a text shows. */
export const loadShown = (
  { fileIds, drawingIds }: References,
  target?: Parameters<typeof drawingsFor>[0],
): Selection[] => [
  withIds('attachments', fileIds),
  drawingsFor(target ?? { documentIds: { select: "SELECT ''", values: [] } }, drawingIds),
];

interface Owner {
  table: TextCollection;
  id: Id;
}

/** Stores a text as a document, and counts that as a change of whose text it is, as the app does. */
export function writeText(
  copy: WorkingCopy,
  {
    owner,
    id,
    blocks,
    isEarlier,
  }: { owner: Owner | null; id?: Id; blocks: readonly DocBlock[]; isEarlier?: boolean },
): Id {
  const documentId = id ?? documentIdFor(owner?.id ?? '');
  const before = copy.get('documents', documentId);
  const blocksBefore = before ? (JSON.parse(before.blocks) as DocBlock[]) : [];
  requireUniqueIds(blocks);
  // It returns as it was. What was deleted for good since is missing in it, and says so.
  if (!isEarlier) {
    requireShown(copy, referencesIn(blocks), referencesIn(blocksBefore));
  }
  const text = JSON.stringify(blocks);
  if (text !== before?.blocks) {
    const now = nowIso();
    copy.put('documents', {
      id: documentId,
      format: 'blocks',
      formatVersion: 1,
      blocks: text,
      plainText: documentToPlainText(blocks),
      createdAt: before?.createdAt ?? now,
      updatedAt: now,
    });
    if (owner?.table === 'concepts') updateConcepts(copy, [owner.id], { documentId });
  }
  return documentId;
}

function requireUniqueIds(blocks: readonly DocBlock[], seen = new Set<string>()): void {
  for (const { id, children } of blocks) {
    if (seen.has(id)) {
      throw new ApiError(
        'inconsistent',
        `The document would have two blocks with the id "${id}". Leave out the id of blocks that are new`,
      );
    }
    seen.add(id);
    requireUniqueIds(children, seen);
  }
}

/** What was there before may stay, even if its file is missing: that is not the fault of this change. */
function requireShown(copy: WorkingCopy, now: References, before: References): void {
  const fileId = now.fileIds.find(
    (id) => !before.fileIds.includes(id) && !copy.get('attachments', id),
  );
  if (fileId) {
    throw new ApiError(
      'inconsistent',
      `There is no file "${fileId}". POST /files stores one and says its id`,
    );
  }
  const count = (ids: readonly Id[], id: Id) => ids.filter((one) => one === id).length;
  const drawingId = now.drawingIds.find((id) => {
    const earlier = count(before.drawingIds, id);
    const isNew = earlier === 0 && !copy.get('drawings', id);
    return isNew || count(now.drawingIds, id) > Math.max(1, earlier);
  });
  if (drawingId !== undefined) {
    throw new ApiError(
      'inconsistent',
      `There is no drawing "${drawingId}" that could be put there: it does not exist, or is on a page already, and each is only on one. ${ONLY_HE_DRAWS}`,
    );
  }
}

/** Why no program draws: docs/decisions/0017-only-the-user-draws.md */
export const ONLY_HE_DRAWS =
  'Nobody but the user can draw, in the app, because arranging shapes takes more computing than the free plan of this server has. When he wants something drawn, offer him a diagram in Mermaid: a ```mermaid block in the text';
