import { referencedAttachmentIds, type Id } from '@/domain';
import { persistence } from './persistence';
import { currentSnapshot } from './snapshot';
import { forgetHistoryInOtherTabs } from './tab-sync';
import { clearHistory } from './transactions';

export interface UnusedContent {
  documentIds: readonly Id[];
  attachmentIds: readonly Id[];
}

/** Content this new may belong to something that another tab has not saved yet. */
const GRACE_PERIOD = 60 * 60_000;
/** Enough for other tabs to forget their history and to save what they have. */
const SETTLE_TIME = 600;

/**
 * Finds documents and files that nothing refers to any more. They remain when a concept or
 * question is deleted, so that deleting can be undone without copying documents around.
 */
export async function findUnusedContent(now: number = Date.now()): Promise<UnusedContent> {
  const { collections, documents, attachments } = await currentSnapshot();
  const owned = new Set<Id | null>([
    ...collections.concepts.map(({ documentId }) => documentId),
    ...collections.questions.map(({ answerDocumentId }) => answerDocumentId),
  ]);
  const isOld = ({ createdAt }: { createdAt: string }) =>
    now - Date.parse(createdAt) > GRACE_PERIOD;

  const unused = documents.filter((document) => !owned.has(document.id) && isOld(document));
  const unusedIds = new Set(unused.map(({ id }) => id));
  const referenced = new Set(
    documents
      .filter(({ id }) => !unusedIds.has(id))
      .flatMap(({ blocks }) => referencedAttachmentIds(blocks)),
  );
  return {
    documentIds: [...unusedIds],
    attachmentIds: attachments
      .filter((attachment) => !referenced.has(attachment.id) && isOld(attachment))
      .map(({ id }) => id),
  };
}

/**
 * Deletes unused content for good. Undo could bring back its owners, so the history of all tabs
 * ends here, and only what is still unused afterwards is deleted.
 */
export async function deleteUnusedContent(
  confirmed: UnusedContent,
  now?: number,
): Promise<boolean> {
  clearHistory();
  forgetHistoryInOtherTabs();
  await new Promise((resolve) => setTimeout(resolve, SETTLE_TIME));
  const current = await findUnusedContent(now);
  const still = (ids: readonly Id[], confirmedIds: readonly Id[]) =>
    ids.filter((id) => confirmedIds.includes(id));
  persistence.enqueue([
    ...still(current.documentIds, confirmed.documentIds).map((id) => ({
      table: 'documents' as const,
      id,
      value: null,
    })),
    ...still(current.attachmentIds, confirmed.attachmentIds).map((id) => ({
      table: 'attachments' as const,
      id,
      value: null,
    })),
  ]);
  return persistence.flush();
}
