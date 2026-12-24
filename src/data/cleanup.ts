import { referencedAttachmentIds, type Id } from '@/domain';
import { journal, persistence } from './persistence';
import { currentSnapshot } from './snapshot';
import { isOnlyTab } from './tab-sync';
import { clearHistory } from './transactions';

export interface UnusedContent {
  documentIds: readonly Id[];
  attachmentIds: readonly Id[];
}

/** Content this new may belong to something that another tab has not saved yet. */
const GRACE_PERIOD = 60 * 60_000;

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
