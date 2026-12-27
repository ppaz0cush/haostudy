import { createId, nowIso, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { edit, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { none } from '../shared/selection';
import { storeFile, type Storage } from './files';
import { toFile, type FileAnswer } from './schema';

export const listFiles = (db: D1Database, page: PageRequest): Promise<Page<FileAnswer>> =>
  listPage(db, {
    ...page,
    table: 'attachments',
    order: 't.created_at DESC, t.id',
    convert: toFile,
  });

export const getFile = async (db: D1Database, id: Id): Promise<FileAnswer> =>
  toFile(await readRecord(db, 'attachments', id));

/** The checksum of more than this takes too long to work out here, so the caller has to send it. */
const MOST_WITHOUT_CHECKSUM = 4 * 1024 * 1024;

/** Stores the content of a file, and says under which checksum. */
export async function receiveContent(
  storage: Storage,
  request: Request,
  checksum: string | undefined,
): Promise<{ sha256: string; size: number }> {
  const size = Number(request.headers.get('Content-Length') ?? Number.NaN);
  if (checksum) {
    await storeFile(storage, checksum, request);
    return { sha256: checksum, size };
  }
  if (size > MOST_WITHOUT_CHECKSUM) {
    throw new ApiError(
      'bad_request',
      'query.sha256: is needed for a file of more than 4 MB. The command sha256sum prints it',
    );
  }
  return storeContent(storage, await request.arrayBuffer());
}

export async function storeContent(
  storage: Storage,
  content: ArrayBuffer | Uint8Array<ArrayBuffer>,
): Promise<{ sha256: string; size: number }> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
  const sha256 = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  await storeFile(
    storage,
    sha256,
    new Request('https://content', {
      method: 'PUT',
      headers: { 'Content-Length': String(content.byteLength) },
      body: content,
    }),
  );
  return { sha256, size: content.byteLength };
}

/** The content has to be stored already, because a record must never point at a file that is not there. */
export const addFile = (
  editor: Editor,
  file: { name: string; mimeType: string; sha256: string; size: number },
): Promise<FileAnswer> =>
  edit(editor, {
    load: [none('attachments')],
    change: (copy) => {
      const id = createId('att');
      copy.put('attachments', { id, ...file, createdAt: nowIso() });
      return toFile(copy.found('attachments', id));
    },
  });
