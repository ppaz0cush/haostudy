import { attachmentIdFromUrl, attachmentUrl, createId, nowIso, type Id } from '@/domain';
import { getGateway, persistence } from './persistence';

/** Object URLs stay valid for the lifetime of the page, so each file is read only once. */
const objectUrls = new Map<Id, Promise<string>>();

/** Stores a file and returns the URL to put into the document. */
export function addAttachment(file: File): string {
  const id = createId('att');
  const attachment = {
    id,
    name: file.name || 'image',
    mimeType: file.type || 'application/octet-stream',
    size: file.size,
    // A plain Blob is stored more reliably than a File, which points at the original on disk.
    blob: new Blob([file], { type: file.type }),
    createdAt: nowIso(),
  };
  objectUrls.set(id, Promise.resolve(URL.createObjectURL(attachment.blob)));
  persistence.enqueue([{ table: 'attachments', id, value: attachment }]);
  return attachmentUrl(id);
}

/** Turns a stored attachment URL into one the browser can display. Other URLs pass through. */
export function resolveAttachmentUrl(url: string): Promise<string> {
  const id = attachmentIdFromUrl(url);
  if (!id) return Promise.resolve(url);
  const existing = objectUrls.get(id);
  if (existing) return existing;
  const loading = getGateway()
    .getAttachment(id)
    .then((attachment) => {
      if (!attachment) throw new Error('This file is no longer stored');
      return URL.createObjectURL(attachment.blob);
    });
  objectUrls.set(id, loading);
  // Allow another attempt after a failure.
  loading.catch(() => objectUrls.delete(id));
  return loading;
}
