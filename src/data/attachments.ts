import {
  attachmentIdFromUrl,
  attachmentUrl,
  createId,
  nowIso,
  type Attachment,
  type Id,
} from '@/domain';
import { getGateway, persistence } from './persistence';

/** Object URLs stay valid for the lifetime of the page, so each file is read only once. */
const objectUrls = new Map<Id, Promise<string>>();

export const createAttachment = (blob: Blob, name: string): Attachment => ({
  id: createId('att'),
  name,
  mimeType: blob.type || 'application/octet-stream',
  size: blob.size,
  // A plain Blob is stored more reliably than a File, which points at the original on disk.
  blob: new Blob([blob], { type: blob.type }),
  createdAt: nowIso(),
});

/** Stores a file and returns the URL to put into the document. */
export function addAttachment(file: File): string {
  const attachment = createAttachment(file, file.name || 'image');
  const { id } = attachment;
  objectUrls.set(id, Promise.resolve(URL.createObjectURL(attachment.blob)));
  persistence.enqueue([{ table: 'attachments', id, value: attachment }]);
  return attachmentUrl(id);
}

/** The content of a stored file, also when it is not saved yet. */
export async function readAttachment(id: Id): Promise<Blob> {
  const unsaved = persistence.get('attachments', id)?.value as Attachment | null | undefined;
  const attachment = unsaved ?? (await getGateway().getAttachment(id));
  if (!attachment) throw new Error('This file is no longer stored');
  return attachment.blob;
}

/** Turns a stored attachment URL into one the browser can display. Other URLs pass through. */
export function resolveAttachmentUrl(url: string): Promise<string> {
  const id = attachmentIdFromUrl(url);
  if (!id) return Promise.resolve(url);
  const existing = objectUrls.get(id);
  if (existing) return existing;
  const loading = readAttachment(id).then((blob) => URL.createObjectURL(blob));
  objectUrls.set(id, loading);
  // Allow another attempt after a failure.
  loading.catch(() => objectUrls.delete(id));
  return loading;
}
