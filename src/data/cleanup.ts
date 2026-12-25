import {
  drawingAttachmentIds,
  referencedAttachmentIds,
  referencedDrawingIds,
  type Id,
} from '@/domain';
import { receiveDocument } from './documents';
import { receiveDrawing } from './drawings';
import type { TableName } from './gateway/types';
import { getGateway, journal, persistence } from './persistence';
import { currentSnapshot } from './snapshot';
import { isOnlyTab } from './tab-sync';
import { clearHistory } from './transactions';

export interface UnusedContent {
  documentIds: readonly Id[];
  drawingIds: readonly Id[];
  attachmentIds: readonly Id[];
}

/** Content this new may belong to something that another tab has not saved yet. */
const GRACE_PERIOD = 60 * 60_000;

/**
 * Finds documents, drawings and files that nothing refers to any more. They remain when a concept or
 * question is deleted, so that deleting can be undone without copying documents around.
 */
export async function findUnusedContent(now: number = Date.now()): Promise<UnusedContent> {
  const { collections, documents, drawings, attachments } = await currentSnapshot();
  const owned = new Set<Id | null>([
    ...collections.concepts.map(({ documentId }) => documentId),
    ...collections.questions.map(({ answerDocumentId }) => answerDocumentId),
  ]);
  const isOld = ({ createdAt }: { createdAt: string }) =>
    now - Date.parse(createdAt) > GRACE_PERIOD;

  const unused = documents.filter((document) => !owned.has(document.id) && isOld(document));
  const unusedIds = new Set(unused.map(({ id }) => id));
  const used = documents.filter(({ id }) => !unusedIds.has(id));
  const shown = new Set(used.flatMap(({ blocks }) => referencedDrawingIds(blocks)));
  const isUnused = (drawing: (typeof drawings)[number]) => !shown.has(drawing.id) && isOld(drawing);
  const referenced = new Set([
    ...(await getGateway().getKeptFileIds()),
    ...used.flatMap(({ blocks }) => referencedAttachmentIds(blocks)),
    ...drawings.filter((drawing) => !isUnused(drawing)).flatMap(drawingAttachmentIds),
  ]);
  return {
    documentIds: [...unusedIds],
    drawingIds: drawings.filter(isUnused).map(({ id }) => id),
    attachmentIds: attachments
      .filter((attachment) => !referenced.has(attachment.id) && isOld(attachment))
      .map(({ id }) => id),
  };
}

/**
 * Another tab could bring back the owner of a document, by undoing or by saving late. So could
 * changes that a closed tab left in the journal, until the next start has recovered them.
 */
export const canCleanUp = async (): Promise<boolean> =>
  (await persistence.flush()) && !journal.hasLeftovers() && (await isOnlyTab());

/**
 * Deletes unused content for good, except for what is used again since it was confirmed. Undo
 * could bring back its owners, so the history ends here. Returns false when it was not possible.
 */
export async function deleteUnusedContent(
  confirmed: UnusedContent,
  now?: number,
): Promise<boolean> {
  if (!(await canCleanUp())) return false;
  clearHistory();
  // Editors hand over what was typed last while they start anew.
  await new Promise((resolve) => setTimeout(resolve));
  if (!(await persistence.flush())) return false;
  const current = await findUnusedContent(now);
  const still = (ids: readonly Id[], confirmedIds: readonly Id[]) =>
    ids.filter((id) => confirmedIds.includes(id));
  const remove = (table: TableName, ids: readonly Id[]) =>
    ids.map((id) => ({ table, id, value: null }));
  const documentIds = still(current.documentIds, confirmed.documentIds);
  const drawingIds = still(current.drawingIds, confirmed.drawingIds);
  persistence.enqueue([
    ...remove('documents', documentIds),
    ...remove('drawings', drawingIds),
    ...remove('attachments', still(current.attachmentIds, confirmed.attachmentIds)),
  ]);
  // Otherwise something deleted would look as if it was still there.
  for (const id of documentIds) receiveDocument(id, null);
  for (const id of drawingIds) receiveDrawing(id, null);
  return persistence.flush();
}
