import type { Attachment, Id } from '@/domain';
import { RequestError, type Connection } from './connection';
import { pathOf } from './reading';

/** How many files are on their way at the same time. */
export const PARALLEL_FILES = 4;

/** Files never change, so nothing has to be calculated or sent twice when saving is repeated. */
const checksums = new WeakMap<Blob, Promise<string>>();
const stored = new WeakMap<Connection, Set<string>>();

/** SHA-256, which is also the name of the file on the server. */
export function checksumOf(content: Blob): Promise<string> {
  const known = checksums.get(content);
  if (known) return known;
  const calculating = content
    .arrayBuffer()
    .then((bytes) => crypto.subtle.digest('SHA-256', bytes))
    .then((digest) =>
      [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join(''),
    );
  checksums.set(content, calculating);
  // Allow another attempt after a failure.
  calculating.catch(() => checksums.delete(content));
  return calculating;
}

/** Sends the content of a file unless the server has it already. Records can refer to it afterwards. */
export async function uploadFile(connection: Connection, { blob }: Attachment): Promise<string> {
  const checksum = await checksumOf(blob);
  const known = stored.get(connection) ?? new Set();
  stored.set(connection, known);
  if (!known.has(checksum)) await connection.putFile(`/files/${checksum}`, blob);
  known.add(checksum);
  return checksum;
}

export async function downloadFile(
  connection: Connection,
  workspaceId: string,
  id: Id,
): Promise<Blob | undefined> {
  try {
    return await connection.getFile(pathOf(workspaceId, 'attachments', id, 'content'));
  } catch (error) {
    if (error instanceof RequestError && error.code === 'not_found') return undefined;
    throw error;
  }
}
