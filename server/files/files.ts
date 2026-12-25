import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';

/** Cloudflare accepts requests of up to 100 MB on the free plan. */
const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Cloudflare charges for what is beyond 10 GB. Several files can arrive at once, so it stops a little earlier. */
export const MAX_TOTAL_BYTES = 9_500_000_000;

const keyOf = (sha256: string) => `files/${sha256}`;

/**
 * Stores the content of a file under its checksum. The storage compares both while it receives the content, so
 * what arrives damaged is refused. Equal files are stored once, and none can ever be overwritten.
 */
export async function storeFile(
  { DB, FILES }: { DB: D1Database; FILES: R2Bucket },
  sha256: string,
  request: Request,
): Promise<void> {
  const size = Number(request.headers.get('Content-Length') ?? Number.NaN);
  if (Number.isNaN(size)) throw new ApiError('bad_request', 'The header Content-Length is missing');
  if (size > MAX_FILE_BYTES) {
    throw new ApiError('too_large', 'A file can have 50 MB at most');
  }
  if (await isStored(DB, sha256)) return;
  const total = await DB.prepare('SELECT coalesce(sum(size), 0) AS total FROM files').first<number>(
    'total',
  );
  if (total! + size > MAX_TOTAL_BYTES) {
    throw new ApiError(
      'too_large',
      'There is no space for more files. All files together can have 9.5 GB, because more would cost money',
    );
  }
  try {
    await FILES.put(keyOf(sha256), request.body ?? '', { sha256 });
  } catch (error) {
    if (!/checksum|sha-?256/i.test(String(error))) throw error;
    throw new ApiError('bad_request', 'The file did not arrive as it was sent');
  }
  await DB.prepare('INSERT OR IGNORE INTO files (sha256, size, stored_at) VALUES (?1, ?2, ?3)')
    .bind(sha256, size, nowIso())
    .run();
}

const isStored = async (db: D1Database, sha256: string): Promise<boolean> =>
  (await db.prepare('SELECT 1 FROM files WHERE sha256 = ?1').bind(sha256).first()) !== null;

interface AttachmentRow {
  name: string;
  mime_type: string;
  size: number;
  sha256: string;
}

/** Browsers show these themselves. Everything else is only offered for download. */
const SHOWN = /^(image|video|audio)\/|^application\/pdf$/;

/**
 * The content of a file for whoever is signed in. It can come from anywhere, for example an SVG from a website, so
 * the browser must neither run scripts in it nor guess that it is something else.
 */
export async function sendFile(
  { DB, FILES }: { DB: D1Database; FILES: R2Bucket },
  workspaceId: string,
  id: string,
  request: Request,
): Promise<Response> {
  const file = await DB.prepare(
    'SELECT name, mime_type, size, sha256 FROM attachments WHERE workspace_id = ?1 AND id = ?2',
  )
    .bind(workspaceId, id)
    .first<AttachmentRow>();
  if (!file) throw new ApiError('not_found', 'This file is not stored');
  const etag = `"${file.sha256}"`;
  const headers = {
    ETag: etag,
    // Content never changes under the same address. "private" keeps it out of shared caches.
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Type': file.mime_type,
    'Content-Disposition': `${SHOWN.test(file.mime_type) ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
  if (request.headers.get('If-None-Match') === etag) {
    return new Response(null, { status: 304, headers });
  }
  const content = await FILES.get(keyOf(file.sha256));
  if (!content) {
    console.error(JSON.stringify({ event: 'file_missing', workspaceId, id, sha256: file.sha256 }));
    throw new ApiError('not_found', 'The content of this file is missing in the storage');
  }
  return new Response(content.body, {
    headers: { ...headers, 'Content-Length': String(content.size) },
  });
}

/** For programs, which know nothing about workspaces. */
export async function sendCurrentFile(
  storage: { DB: D1Database; FILES: R2Bucket },
  id: string,
  request: Request,
): Promise<Response> {
  const workspace = await storage.DB.prepare(
    "SELECT id FROM workspaces WHERE status = 'current'",
  ).first<{ id: string }>();
  return sendFile(storage, workspace?.id ?? '', id, request);
}
