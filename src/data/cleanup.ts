import type { Id } from '@/domain';
import { receiveDocument } from './documents';
import { receiveDrawing } from './drawings';
import type { TableName } from '@/contract';
import { useEntities } from './entity-store';
import type { LoadedRecords } from './gateway/types';
import { idsIn } from './ids-in';
import { journal, persistence, type QueuedChange } from './persistence';
import { readAllContent } from './read-content';
import { isOnlyTab } from './sync';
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
export async function findUnusedContent(now?: number): Promise<UnusedContent> {
  const { documents, drawings, attachments } = await findUnused(now);
  const idsOf = (records: readonly { id: Id }[]) => records.map(({ id }) => id);
  return {
    documentIds: idsOf(documents),
    drawingIds: idsOf(drawings),
    attachmentIds: idsOf(attachments),
  };
}

async function findUnused(
  now = Date.now(),
): Promise<{ [K in keyof LoadedRecords]: LoadedRecords[K][] }> {
  const [documents, drawings, attachments] = await Promise.all([
    readAllContent('documents'),
    readAllContent('drawings'),
    readAllContent('attachments'),
  ]);
  const { concepts, questions } = useEntities.getState();
  // Changes that this start could not recover. A later one may.
  const unsaved = journal.readRaw();
  const isOld = ({ createdAt }: { createdAt: string }) =>
    now - Date.parse(createdAt) > GRACE_PERIOD;

  const owned = new Set<Id | null>([
    ...Array.from(concepts.values(), ({ documentId }) => documentId),
    ...Array.from(questions.values(), ({ answerDocumentId }) => answerDocumentId),
    ...idsIn(['document'], unsaved),
  ]);
  const unusedDocuments = new Set(documents.filter((it) => !owned.has(it.id) && isOld(it)));
  const usedDocuments = documents.filter((document) => !unusedDocuments.has(document));
  const shown = idsIn(['drawing', 'file'], [usedDocuments, unsaved]);
  const unusedDrawings = new Set(drawings.filter((it) => !shown.has(it.id) && isOld(it)));
  const usedDrawings = drawings.filter((drawing) => !unusedDrawings.has(drawing));
  const referenced = new Set([...shown, ...idsIn(['file'], usedDrawings)]);
  return {
    documents: [...unusedDocuments],
    drawings: [...unusedDrawings],
    attachments: attachments.filter((file) => !referenced.has(file.id) && isOld(file)),
  };
}

/** Another tab could bring back the owner of a document, by undoing or by saving late. */
export const canCleanUp = async (): Promise<boolean> =>
  (await persistence.flush()) && (await isOnlyTab());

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
  const { documents, drawings, attachments } = await findUnused(now);
  const remove = (table: TableName, records: readonly { id: Id }[], ids: readonly Id[]) =>
    records
      .filter(({ id }) => ids.includes(id))
      .map((base): QueuedChange => ({ table, id: base.id, value: null, base }));
  const changes = [
    ...remove('documents', documents, confirmed.documentIds),
    ...remove('drawings', drawings, confirmed.drawingIds),
    ...remove('attachments', attachments, confirmed.attachmentIds),
  ];
  persistence.enqueue(changes);
  // Otherwise something deleted would look as if it was still there.
  for (const { table, id } of changes) {
    if (table === 'documents') receiveDocument(id, null);
    if (table === 'drawings') receiveDrawing(id, null);
  }
  return persistence.flush();
}
