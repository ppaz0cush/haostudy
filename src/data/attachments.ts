import {
  attachmentIdFromUrl,
  attachmentUrl,
  createId,
  nowIso,
  type Attachment,
  type Id,
} from '@/domain';
import { toDataUrl } from '@/shared/lib/data-url';
import { persistence } from './persistence';
import { readAttachment } from './read-content';

/** Addresses stay valid for the lifetime of the page, so each file is read only once. */
const addresses = new Map<Id, Promise<string>>();

/** Browsers show these without running anything that is in them. From a list of types, they would take the last one. */
const HARMLESS = /^(image\/(?!svg)[^,]*|(video|audio)\/[^,]*|application\/pdf)$/;

/**
 * An SVG or a web page can contain scripts. The browser runs them when the user opens the file in a tab of its own,
 * and with an ordinary object URL they could read and change everything here. The security policy of the page does not
 * prevent that. So an SVG gets an address that belongs to no website, and other files can only be saved.
 */
async function toAddress(blob: Blob): Promise<string> {
  if (HARMLESS.test(blob.type)) return URL.createObjectURL(blob);
  if (blob.type.startsWith('image/svg')) return toDataUrl(blob);
  return URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
}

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
  addresses.set(id, toAddress(attachment.blob));
  persistence.enqueue([{ table: 'attachments', id, value: attachment }]);
  return attachmentUrl(id);
}

/** Turns a stored attachment URL into one the browser can display. Other URLs pass through. */
export function resolveAttachmentUrl(url: string): Promise<string> {
  const id = attachmentIdFromUrl(url);
  if (!id) return Promise.resolve(url);
  const existing = addresses.get(id);
  if (existing) return existing;
  const loading = readAttachment(id).then(toAddress);
  addresses.set(id, loading);
  // Allow another attempt after a failure.
  loading.catch(() => addresses.delete(id));
  return loading;
}
