import { createAttachment } from '@/data';
import type { Attachment, Id } from '@/domain';
import type { DrawingDraft } from './engine';

/** Finds the attachment of each file in a drawing, and creates those that are new. */
export function collectFiles(
  draft: Pick<DrawingDraft, 'fileIds' | 'readFile'>,
  known: Readonly<Record<string, Id>>,
): { files: Record<string, Id>; newFiles: Attachment[] } {
  const files: Record<string, Id> = {};
  const newFiles: Attachment[] = [];
  for (const fileId of draft.fileIds) {
    // Known files are kept even if the engine could not load them.
    const knownId = known[fileId];
    if (knownId) {
      files[fileId] = knownId;
      continue;
    }
    const blob = draft.readFile(fileId);
    if (!blob) continue;
    const attachment = createAttachment(blob, 'image');
    newFiles.push(attachment);
    files[fileId] = attachment.id;
  }
  return { files, newFiles };
}
