import { referencedAttachmentIds, type Id } from '@/domain';
import { useEntities } from './entity-store';
import { persistence } from './persistence';
import { currentSnapshot } from './snapshot';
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
  const { documents, attachments } = await currentSnapshot();
  const { concepts, questions } = useEntities.getState();
  const owned = new Set<Id | null>();
  for (const { documentId } of concepts.values()) owned.add(documentId);
  for (const { answerDocumentId } of questions.values()) owned.add(answerDocumentId);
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

/** Deletes unused content for good. Undo is reset, because it could bring back its owners. */
export async function deleteUnusedContent({
  documentIds,
  attachmentIds,
}: UnusedContent): Promise<boolean> {
  clearHistory();
  persistence.enqueue([
    ...documentIds.map((id) => ({ table: 'documents' as const, id, value: null })),
    ...attachmentIds.map((id) => ({ table: 'attachments' as const, id, value: null })),
  ]);
  return persistence.flush();
}
