import {
  attachmentIdFromUrl,
  createId,
  documentIdFor,
  documentToPlainText,
  hasNotes,
  isNewSpace,
  markdownToBlocks,
  nowIso,
  updateConcepts,
  updateQuestions,
  updateTemplate,
  withStoredLinks,
  type DocBlock,
  type Id,
  type TextCollection,
} from '@/domain';
import { ApiError } from '../http/errors';
import { withIds, type Selection } from '../shared/selection';
import type { WorkingCopy } from '../shared/working-copy';
import { acceptBlocks } from './blocks';
import type { NewText, SentBlock } from './schema';
import { requireDiagramsKept } from './diagrams';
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
    if (type === 'drawing' && props?.drawingId) all.drawingIds.push(String(props.drawingId));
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
    requireDiagramsKept(blocksBefore, blocks);
  }
  requireNotesAllowed(copy, blocks);

  const text = JSON.stringify(isEarlier ? blocks : withStoredLinks(blocks, copy.space));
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
    if (owner?.table === 'questions') {
      updateQuestions(copy, [owner.id], { answerDocumentId: documentId });
    }
    if (owner?.table === 'templates') updateTemplate(copy, owner.id, { documentId });
  }
  return documentId;
}

/** The version of the app from before can only open a text without notes, and the workspaces that it knows have to stay as they are. */
function requireNotesAllowed({ space }: WorkingCopy, blocks: readonly DocBlock[]): void {
  if (isNewSpace(space) || !hasNotes(blocks)) return;
  throw new ApiError(
    'bad_request',
    'Nothing was changed: only Tech and Life have notes on words and blocks. In Markdown, write "\\{==" and "\\{>>" when you mean the signs themselves',
  );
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
  const drawingId = now.drawingIds.find(
    (id) => !before.drawingIds.includes(id) && !copy.get('drawings', id),
  );
  if (drawingId) {
    throw new ApiError(
      'inconsistent',
      `The drawing "${drawingId}" does not exist, or another document shows it already. A drawing belongs to one document`,
    );
  }
}
