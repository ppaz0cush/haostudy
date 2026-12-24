import { createAttachment, saveDrawing } from '@/data';
import type { Attachment, DrawingContent, Id } from '@/domain';
import type { DrawingDraft } from './engine';

/** Saves what was drawn, with new images as attachments. Returns the content as it is now. */
export function saveDraft(id: Id, basedOn: DrawingContent, draft: DrawingDraft): DrawingContent {
  const files: Record<string, Id> = {};
  const newFiles: Attachment[] = [];
  for (const fileId of draft.fileIds) {
    // Known files are kept even if the engine could not load them.
    const known = basedOn.files[fileId];
    if (known) {
      files[fileId] = known;
      continue;
    }
    const blob = draft.readFile(fileId);
    if (!blob) continue;
    const attachment = createAttachment(blob, 'image');
    newFiles.push(attachment);
    files[fileId] = attachment.id;
  }
  const { formatVersion, scene, plainText } = draft;
  const content = { format: basedOn.format, formatVersion, scene, files, plainText };
  saveDrawing(id, content, { basedOn, newFiles });
  return content;
}
