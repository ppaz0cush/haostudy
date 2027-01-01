import { nowIso } from '@/domain';
import { ApiError } from '../http/errors';
import { MAX_TOTAL_BYTES } from '../limits';

/** Cloudflare accepts requests of up to 100 MB on the free plan. */
const MAX_FILE_BYTES = 50 * 1024 * 1024;

const keyOf = (sha256: string) => `files/${sha256}`;

export interface Storage {
  DB: D1Database;
  FILES: R2Bucket;
}

/**
 * Stores the content of a file under its checksum. The storage compares both while it receives the content, so
 * what arrives damaged is refused. Equal files are stored once, and none can ever be overwritten.
 */
export async function storeFile(storage: Storage, sha256: string, request: Request): Promise<void> {
  const { DB: db, FILES: files } = storage;
  const size = Number(request.headers.get('Content-Length') ?? Number.NaN);
  if (Number.isNaN(size)) throw new ApiError('bad_request', 'The header Content-Length is missing');
  if (size > MAX_FILE_BYTES) {
    throw new ApiError('too_large', 'A file can have 50 MB at most');
  }
  if (await isStored(db, sha256)) return;
  const upload = await reserveSpace(storage, sha256, size);
  try {
    await files.put(keyOf(sha256), request.body ?? '', { sha256 });
  } catch (error) {
    // After any other failure, the file may be stored nevertheless. Then its space stays taken.
    if (!/checksum|sha-?256/i.test(String(error))) throw error;
    await db.prepare('DELETE FROM uploads WHERE id = ?1').bind(upload).run();
    throw new ApiError('bad_request', 'The file did not arrive as it was sent');
  }
  await db.batch(noteStored(db, sha256, size));
}

const isStored = async (db: D1Database, sha256: string): Promise<boolean> =>
  (await db.prepare('SELECT 1 FROM files WHERE sha256 = ?1').bind(sha256).first()) !== null;

const noteStored = (db: D1Database, sha256: string, size: number): D1PreparedStatement[] => [
  db
    .prepare('INSERT OR IGNORE INTO files (sha256, size, stored_at) VALUES (?1, ?2, ?3)')
    .bind(sha256, size, nowIso()),
  db.prepare('DELETE FROM uploads WHERE sha256 = ?1').bind(sha256),
];

/** Takes the space for a file before it arrives, and returns the id of the upload. Fails when there is not enough. */
async function reserveSpace(storage: Storage, sha256: string, size: number): Promise<string> {
  const id = crypto.randomUUID();
  const reserve = async () => {
    const { results } = await storage.DB.prepare(
      `INSERT INTO uploads (id, sha256, size, started_at) SELECT ?1, ?2, ?3, ?4
       WHERE coalesce((SELECT bytes FROM files_total), (SELECT sum(size) FROM files), 0)
         + (SELECT coalesce(sum(size), 0) FROM uploads) + ?3 <= ?5
       RETURNING id`,
    )
      .bind(id, sha256, size, nowIso(), MAX_TOTAL_BYTES)
      .all();
    return results.length > 0;
  };
  if (await reserve()) return id;
  await settleOldUploads(storage);
  if (await reserve()) return id;
  throw new ApiError(
    'too_large',
    'There is no space for more files. All files together can have 9 GB, because more would cost money',
  );
}

/** No upload takes that long. */
const OLD = 24 * 60 * 60_000;
/** One request may only ask the storage so often. */
const MOST_AT_ONCE = 40;

/** Finds out whether files are stored whose upload has never ended, for example because the server was stopped. */
async function settleOldUploads({ DB: db, FILES: files }: Storage): Promise<void> {
  const limit = new Date(Date.now() - OLD).toISOString();
  const { results: old } = await db
    .prepare('SELECT DISTINCT sha256 FROM uploads WHERE started_at < ?1 LIMIT ?2')
    .bind(limit, MOST_AT_ONCE)
    .all<{ sha256: string }>();
  const statements = await Promise.all(
    old.map(async ({ sha256 }) => {
      const file = await files.head(keyOf(sha256));
      if (file) return noteStored(db, sha256, file.size);
      // The same content may be on its way again at this moment.
      const forget = db.prepare('DELETE FROM uploads WHERE sha256 = ?1 AND started_at < ?2');
      return [forget.bind(sha256, limit)];
    }),
  );
  if (old.length > 0) await db.batch(statements.flat());
}

/** Null when there is no such file. */
export const readStoredFile = (files: R2Bucket, sha256: string): Promise<R2ObjectBody | null> =>
  files.get(keyOf(sha256));

interface AttachmentRow {
  name: string;
  mime_type: string;
  size: number;
  sha256: string;
}

/**
 * Browsers show these themselves. Everything else is only offered for download, and without its type: the security policy
 * of the app allows scripts from its own address, so a stored file must never look like one. A list of types is no type.
 */
const SHOWN = /^((image|video|audio)\/[^,]*|application\/pdf)$/;

export const readAttachment = (
  db: D1Database,
  workspaceId: string,
  id: string,
): Promise<AttachmentRow | null> =>
  db
    .prepare(
      'SELECT name, mime_type, size, sha256 FROM attachments WHERE workspace_id = ?1 AND id = ?2',
    )
    .bind(workspaceId, id)
    .first<AttachmentRow>();

/**
 * The content of a file. It can come from anywhere, for example an SVG from a website, so the browser must neither run scripts in it nor guess that it is something else. `more` says who may
 * keep it, and what it is called. Null when the storage does not have it.
 */
export async function sendContent(
  files: R2Bucket,
  { mime_type: type, sha256 }: AttachmentRow,
  request: Request,
  more: (isShown: boolean) => Record<string, string>,
): Promise<Response | null> {
  const etag = `"${sha256}"`;
  const isShown = SHOWN.test(type);
  const headers = {
    ETag: etag,
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
    ...more(isShown),
    'Content-Type': isShown ? type : 'application/octet-stream',
  };
  if (request.headers.get('If-None-Match') === etag) {
    return new Response(null, { status: 304, headers });
  }
  const content = await readStoredFile(files, sha256);
  return (
    content &&
    new Response(content.body, { headers: { ...headers, 'Content-Length': String(content.size) } })
  );
}

/** For whoever is signed in. */
export async function sendFile(
  { DB, FILES }: Storage,
  workspaceId: string,
  id: string,
  request: Request,
): Promise<Response> {
  const file = await readAttachment(DB, workspaceId, id);
  if (!file) throw new ApiError('not_found', 'This file is not stored');
  const answer = await sendContent(FILES, file, request, (isShown) => ({
    // Content never changes under the same address. "private" keeps it out of shared caches.
    'Cache-Control': 'private, max-age=31536000, immutable',
    'Content-Disposition': `${isShown ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
  }));
  if (answer) return answer;
  console.error(JSON.stringify({ event: 'file_missing', workspaceId, id, sha256: file.sha256 }));
  throw new ApiError('not_found', 'The content of this file is missing in the storage');
}

/** For programs, which know nothing about workspaces. */
export async function sendCurrentFile(
  storage: Storage,
  id: string,
  request: Request,
): Promise<Response> {
  const workspace = await storage.DB.prepare(
    "SELECT id FROM workspaces WHERE status = 'current'",
  ).first<{ id: string }>();
  return sendFile(storage, workspace?.id ?? '', id, request);
}
